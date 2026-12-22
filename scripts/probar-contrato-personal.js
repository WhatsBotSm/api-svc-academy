// Prueba de contrato: lo que academy espera de /internal/* de api-svc-personal.
// Requiere personal corriendo (API_URL_PERSONAL) con al menos un mentor y la cuenta PRUEBA_ID_CAT_USER (1).
// Uso: npm run probar:contrato
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const modo = process.argv[2]

// Modos de falla: se corren en un proceso aparte porque env.js se lee una sola vez al importar.
if (modo === '--falla') {
  const personal = await import('../src/funciones/personal/clientePersonal.js')
  try {
    await personal.listarPersonalDual()
    console.log('SIN_ERROR')
  } catch (e) {
    console.log(`STATUS_${e.status}`)
  }
  process.exit(0)
}

const personal = await import('../src/funciones/personal/clientePersonal.js')
let ok = 0, mal = 0
const check = (nombre, cond, extra = '') => {
  if (cond) { ok++; console.log(`  ✔ ${nombre}`) } else { mal++; console.log(`  ✘ ${nombre} ${extra}`) }
}
const tipos = (obj, esperado) =>
  Object.entries(esperado).every(([k, t]) => k in obj && (t.split('|').some((x) => (x === 'null' ? obj[k] === null : typeof obj[k] === x))))

const RESUMEN = { id_personal_dual: 'number', tipo: 'string', id_empresa: 'number|null', id_persona: 'number', activo: 'boolean' }
const PERSONA = {
  nombre: 'string|null', apellido_paterno: 'string|null', apellido_materno: 'string|null', telefono: 'string|null',
  correo: 'string', id_externo: 'string|null', origen_datos: 'string', nombre_completo: 'string',
}

console.log('— listar personal dual')
const lista = await personal.listarPersonalDual({}, 'contrato-academy')
check('devuelve un arreglo', Array.isArray(lista))
check('hay al menos un mentor para probar', lista.length > 0)
check('cada elemento tiene la forma de resumen', lista.every((x) => tipos(x, RESUMEN)), JSON.stringify(lista[0]))
check('solo MENTOR_UE y MENTOR_ACADEMICO', lista.every((x) => ['MENTOR_UE', 'MENTOR_ACADEMICO'].includes(x.tipo)))
check('no trae nombres (solo ids)', lista.every((x) => !('nombre' in x) && !('persona' in x)))
const ue = lista.find((x) => x.tipo === 'MENTOR_UE')
if (ue?.id_empresa) {
  const f = await personal.listarPersonalDual({ tipo: 'MENTOR_UE', id_empresa: ue.id_empresa })
  check('filtro tipo + id_empresa', f.length > 0 && f.every((x) => x.tipo === 'MENTOR_UE' && x.id_empresa === ue.id_empresa))
}

console.log('— obtener personal dual')
const uno = await personal.obtenerPersonalDual(lista[0].id_personal_dual)
check('obtener devuelve la misma forma', tipos(uno, RESUMEN) && uno.id_personal_dual === lista[0].id_personal_dual)
check('id inexistente devuelve null', (await personal.obtenerPersonalDual(2_000_000_000)) === null)

console.log('— resolver')
const r = await personal.resolver({ persona_ids: [lista[0].id_persona, 2_000_000_000], personal_dual_ids: [lista[0].id_personal_dual] })
const p = r.personas[lista[0].id_persona]
check('personas es un mapa por id_persona', p && tipos(p, PERSONA), JSON.stringify(p))
check('persona trae el rol de su cuenta (academy lo usa al crear perfiles de alumno)', p?.rol === lista[0].tipo, JSON.stringify(p))
check('id inexistente no aparece', !(2_000_000_000 in r.personas))
const pd = r.personal_dual[lista[0].id_personal_dual]
check('personal_dual trae resumen + persona', pd && tipos(pd, RESUMEN) && tipos(pd.persona, PERSONA))
const vacio = await personal.resolver({})
check('resolver sin ids devuelve mapas vacíos', Object.keys(vacio.personas).length === 0 && Object.keys(vacio.personal_dual).length === 0)
const muchos = await personal.resolver({ persona_ids: [...Array.from({ length: 450 }, (_, i) => 1_500_000_000 + i), lista[0].id_persona] })
check('más de 200 ids se parten en lotes', lista[0].id_persona in muchos.personas)

console.log('— estado de una cuenta')
const ID_CUENTA = Number(process.env.PRUEBA_ID_CAT_USER ?? 1) // una cuenta que exista en personal
const cuenta = await personal.estadoCuenta(ID_CUENTA)
check('estadoCuenta devuelve { id_cat_user, activo, rol, permisos }', cuenta && tipos(cuenta, { id_cat_user: 'number', activo: 'boolean', rol: 'string' }) && Array.isArray(cuenta.permisos) && cuenta.id_cat_user === ID_CUENTA, JSON.stringify(cuenta))
check('cuenta inexistente devuelve null', (await personal.estadoCuenta(2_000_000_000)) === null)

console.log('— fallas')
const correr = (envExtra) => execFileSync(process.execPath, [fileURLToPath(import.meta.url), '--falla'], { env: { ...process.env, DOTENV_CONFIG_PATH: '/dev/null', ...envExtra }, encoding: 'utf8' }).trim().split('\n').pop()
check('INTERNAL_TOKEN incorrecto → 502', correr({ INTERNAL_TOKEN: 'otro-token' }) === 'STATUS_502')
check('personal caído → 503', correr({ API_URL_PERSONAL: 'http://127.0.0.1:9/api' }) === 'STATUS_503')
check('personal no responde a tiempo → 503', correr({ API_URL_PERSONAL: 'http://10.255.255.1/api', TIMEOUT_PERSONAL_MS: '500' }) === 'STATUS_503')

console.log(`\nRESULTADO: ${ok} ok, ${mal} fallos`)
process.exit(mal ? 1 : 0)
