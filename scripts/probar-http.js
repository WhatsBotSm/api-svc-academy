// Pruebas HTTP de api-svc-academy: sesión, estado de la cuenta, id_alumno, perfil del alumno, catálogo de
// programas, /enlace/alumnos, unidades económicas (alta y estatus por el Enlace; información e iniciativas
// por la propia Unidad Económica, rol MENTOR_UE).
// Levanta su propia instancia de academy (puerto PRUEBA_PORT, 4092) apuntando a un personal FALSO, para
// controlar qué cuentas están activas; la BD es la del .env. Firma tokens con la llave PRIVADA de desarrollo.
// Uso: PRUEBA_JWT_PRIVATE_KEY_PATH=../api-svc-personal/keys/private.pem npm run probar:http
// (la llave privada debe ser la pareja de JWT_PUBLIC_KEY_PATH del .env de academy; si no, todo da 401)
import fs from 'node:fs'
import http from 'node:http'
import crypto from 'node:crypto'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import jwt from 'jsonwebtoken'
import { db, pool } from '../src/configuraciones/baseDatos.js'

// --- personal falso: /internal/cuentas/:id y /internal/personas/resolver
const cuentas = new Map()
const personas = new Map() // id_persona -> { rol, id_externo, ... } como lo devuelve resolver
const personalDual = new Map() // id_personal_dual -> { persona }
const llamadas = new Map()
const responder = (res, status, cuerpo) =>
  res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(cuerpo ?? {}))
const falso = http.createServer(async (req, res) => {
  if (req.headers['x-internal-token'] !== process.env.INTERNAL_TOKEN) return res.writeHead(401).end()
  if (req.method === 'POST' && req.url === '/api/internal/personas/resolver') {
    let cuerpo = ''
    for await (const trozo of req) cuerpo += trozo
    const { persona_ids = [], personal_dual_ids = [] } = JSON.parse(cuerpo || '{}')
    const encontradas = Object.fromEntries(persona_ids.filter((id) => personas.has(id)).map((id) => [id, personas.get(id)]))
    const pd = Object.fromEntries(personal_dual_ids.filter((id) => personalDual.has(id)).map((id) => [id, { id_personal_dual: id, ...personalDual.get(id) }]))
    return responder(res, 200, { personas: encontradas, personal_dual: pd })
  }
  const pdm = /^\/api\/internal\/personal-dual\/(\d+)$/.exec(req.url)
  if (pdm) {
    const pd = personalDual.get(Number(pdm[1]))
    if (!pd) return responder(res, 404)
    return responder(res, 200, { id_personal_dual: Number(pdm[1]), tipo: pd.tipo, id_empresa: pd.id_empresa ?? null, id_persona: null, activo: pd.activo ?? true })
  }
  if (req.url.startsWith('/api/internal/personal-dual?')) {
    const q = new URL(req.url, 'http://x').searchParams
    return responder(res, 200, [...personalDual].filter(([, p]) => p.tipo === q.get('tipo') && String(p.id_empresa) === q.get('id_empresa'))
      .map(([id, p]) => ({ id_personal_dual: id, tipo: p.tipo, id_empresa: p.id_empresa, id_persona: null, activo: p.activo ?? true })))
  }
  const m = /^\/api\/internal\/cuentas\/(\d+)$/.exec(req.url)
  if (!m) return res.writeHead(404).end()
  const id = Number(m[1])
  llamadas.set(id, (llamadas.get(id) ?? 0) + 1)
  const c = cuentas.get(id)
  if (!c) return responder(res, 404)
  responder(res, 200, { id_cat_user: id, ...c })
})
await new Promise((r) => falso.listen(0, '127.0.0.1', r))

// --- academy propia
const PUERTO = Number(process.env.PRUEBA_PORT ?? 4092)
const BASE = `http://127.0.0.1:${PUERTO}/api`
const CACHE_MS = 800
const academy = spawn(process.execPath, [fileURLToPath(new URL('../app.js', import.meta.url))], {
  env: { ...process.env, PORT: String(PUERTO), API_URL_PERSONAL: `http://127.0.0.1:${falso.address().port}/api`, CACHE_CUENTA_MS: String(CACHE_MS), NUM_REQ_MAX_API: '10000' }, // la suite hace más de 100 peticiones por minuto
  stdio: ['ignore', 'ignore', 'inherit'],
})
for (let i = 0; i < 50; i++) {
  try { if ((await fetch(BASE.replace(/\/api$/, '/health'))).ok) break } catch {}
  await new Promise((r) => setTimeout(r, 100))
}
const esperar = (ms) => new Promise((r) => setTimeout(r, ms))
const priv = fs.readFileSync(process.env.PRUEBA_JWT_PRIVATE_KEY_PATH)
const firmar = (claims, opts = {}, llave = priv) =>
  jwt.sign(claims, llave, { algorithm: 'RS256', issuer: 'api-svc-personal', audience: 'uttec-dual', expiresIn: '5m', ...opts })

let ok = 0, mal = 0
const check = (nombre, cond, extra = '') => {
  if (cond) { ok++; console.log(`  ✔ ${nombre}`) } else { mal++; console.log(`  ✘ ${nombre} ${extra}`) }
}
async function pedir(metodo, ruta, token, body, headers = {}) {
  const r = await fetch(BASE + ruta, {
    method: metodo,
    headers: {
      ...headers,
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })
  const txt = await r.text()
  let json = null
  try { json = JSON.parse(txt) } catch {}
  return { status: r.status, json, txt, headers: r.headers }
}
const get = (ruta, token, headers) => pedir('GET', ruta, token, undefined, headers)
const post = (ruta, token, body) => pedir('POST', ruta, token, body)
const put = (ruta, token, body) => pedir('PUT', ruta, token, body)
const del = (ruta, token) => pedir('DELETE', ruta, token)
const st = (r, s) => [r.status === s, `(status ${r.status} ${r.txt.slice(0, 160)})`]

// Datos de prueba: personas ficticias (ids altos) y un programa temporal
const PERSONA_CON_PERFIL = 900_001, PERSONA_SIN_PERFIL = 900_002, PERSONA_DUPLICADA = 900_003
const NUEVO = 900_010, SIN_MATRICULA = 900_011, MATRICULA_OCUPADA = 900_012, DE_ENLACE = 900_020, MENTOR = 900_021
const OTRO = 900_013
// Permisos de cada rol, iguales a src/configuraciones/perfiles.js de api-svc-personal (contrato de permisos)
const PERMISOS = {
  ALUMNO: ['solicitudes:crear', 'solicitudes:ver_propias', 'estadia:ver_propia', 'formatos:ver_propios', 'formatos:editar_propios',
    'formatos:enviar', 'actividades:gestionar_propias', 'puestos:gestionar_propios', 'perfil:editar'],
  MENTOR_UE: ['alumnos:ver_asignados_ue', 'evaluacion:calificar', 'formatos:ver_asignados', 'catalogo_competencias:ver', 'perfil:editar'],
  MENTOR_ACADEMICO: ['alumnos:ver_supervisados', 'formatos:ver_asignados', 'historial:ver', 'perfil:editar'],
  ENLACE_DUAL: ['catalogos:administrar', 'personas:administrar', 'solicitudes:gestionar', 'asignaciones:gestionar', 'formatos:revisar',
    'formatos:ver_todos', 'dashboard:ver', 'perfil:editar'],
}
const PERSONAS_PRUEBA = [PERSONA_CON_PERFIL, PERSONA_SIN_PERFIL, PERSONA_DUPLICADA, NUEVO, SIN_MATRICULA, MATRICULA_OCUPADA, DE_ENLACE, OTRO]
let idPrograma, idProgramaInactivo
const programasCreados = []
let formatosInsertados = []
let escalaInsertada = []
const empresasCreadas = []
try {
  idPrograma = (await db.one(`INSERT INTO cat_programa_educativo (division, nombre_carrera, "version") VALUES ('PRUEBA','Programa de prueba','2024') RETURNING id_cat_programa_educativo`)).id_cat_programa_educativo
  idProgramaInactivo = (await db.one(`INSERT INTO cat_programa_educativo (division, nombre_carrera, "version", activo) VALUES ('PRUEBA','Programa inactivo de prueba','2020', false) RETURNING id_cat_programa_educativo`)).id_cat_programa_educativo
  const alta = (mat, persona) => db.one(`INSERT INTO alumno (matricula, id_cat_programa_educativo, id_persona) VALUES ($1,$2,$3) RETURNING id_alumno`, [mat, idPrograma, persona])
  const conPerfil = await alta('PRUEBA-0001', PERSONA_CON_PERFIL)
  await alta('PRUEBA-0002', PERSONA_DUPLICADA)
  await alta('PRUEBA-0003', PERSONA_DUPLICADA)

  const activa = (rol, permisos) => ({ activo: true, rol, permisos })
  // Los permisos del rol ENLACE_DUAL que usan estas rutas (perfiles.js de personal)
  cuentas.set(1, activa('ENLACE_DUAL', PERMISOS.ENLACE_DUAL))
  cuentas.set(3, activa('ENLACE_DUAL', []))
  cuentas.set(2, activa('MENTOR_UE', ['evaluacion:calificar']))
  for (const id of PERSONAS_PRUEBA) cuentas.set(id, activa('ALUMNO', PERMISOS.ALUMNO))
  personas.set(NUEVO, { rol: 'ALUMNO', id_externo: 'PRUEBA-0010' })
  personas.set(SIN_MATRICULA, { rol: 'ALUMNO', id_externo: null })
  personas.set(MATRICULA_OCUPADA, { rol: 'ALUMNO', id_externo: 'PRUEBA-0001' })
  personas.set(DE_ENLACE, { rol: 'ALUMNO', id_externo: 'PRUEBA-0020' })
  personas.set(MENTOR, { rol: 'MENTOR_UE', id_externo: null })
  personas.get(NUEVO).nombre_completo = 'Alumno Nuevo Prueba'
  personalDual.set(77, { tipo: 'MENTOR_UE', persona: { nombre_completo: 'Mentor UE Prueba', rol: 'MENTOR_UE' } })

  const alumno = (id_persona) => firmar({ id_persona, rol: 'ALUMNO', permisos: ['formatos:ver_propios'], id_personal_dual: null, id_empresa: null }, { subject: String(id_persona) })
  const enlace = firmar({ id_persona: 1, rol: 'ENLACE_DUAL', permisos: ['catalogos:administrar'], id_personal_dual: 1, id_empresa: null }, { subject: '1' })
  const mentorUe = firmar({ id_persona: 2, rol: 'MENTOR_UE', permisos: ['evaluacion:calificar'], id_personal_dual: 2, id_empresa: 7 }, { subject: '2' })
  // La Unidad Económica entra con la cuenta de su Mentor de UE: el id_empresa del token decide qué empresa edita
  const ue = (id_empresa) => firmar({ id_persona: 2, rol: 'MENTOR_UE', permisos: ['evaluacion:calificar'], id_personal_dual: 2, id_empresa }, { subject: '2' })

  console.log('— básicos')
  let r = await fetch(BASE.replace(/\/api$/, '') + '/health'); check('GET /health 200', r.status === 200)
  r = await get(''); check('GET /api 200', ...st(r, 200))
  r = await get('/no-existe'); check('ruta inexistente 404', ...st(r, 404))
  r = await get('', null, { idTrackingReq: 'xyz-789' }); check('idTrackingReq entrante se reutiliza', r.headers.get('idtrackingreq') === 'xyz-789')
  check('Cache-Control: no-store y sin ETag (los datos personales no quedan en la caché del navegador)', r.headers.get('cache-control') === 'no-store' && !r.headers.get('etag'), `(${r.headers.get('cache-control')}, etag ${r.headers.get('etag')})`)

  console.log('— verificación del JWT')
  r = await get('/sesion'); check('sin token 401', ...st(r, 401))
  r = await get('/sesion', 'basura'); check('token basura 401', ...st(r, 401))
  const otra = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs8', format: 'pem' })
  r = await get('/sesion', firmar({ id_persona: 1, rol: 'ENLACE_DUAL' }, { subject: '1' }, otra)); check('firmado con otra llave 401', ...st(r, 401))
  r = await get('/sesion', firmar({ id_persona: 1, rol: 'ENLACE_DUAL' }, { subject: '1', expiresIn: -5 })); check('expirado 401', ...st(r, 401))
  r = await get('/sesion', firmar({ id_persona: 1, rol: 'ENLACE_DUAL' }, { subject: '1', issuer: 'otro' })); check('otro issuer 401', ...st(r, 401))
  r = await get('/sesion', firmar({ id_persona: 1, rol: 'ENLACE_DUAL' }, { subject: '1', audience: 'otra' })); check('otra audience 401', ...st(r, 401))
  const sinFirma = Buffer.from('{"alg":"none"}').toString('base64url') + '.' + Buffer.from('{"sub":"1","id_persona":1,"rol":"ENLACE_DUAL","iss":"api-svc-personal","aud":"uttec-dual"}').toString('base64url') + '.'
  r = await get('/sesion', sinFirma); check('alg=none 401', ...st(r, 401))
  const hs = jwt.sign({ id_persona: 1, rol: 'ENLACE_DUAL' }, fs.readFileSync(process.env.JWT_PUBLIC_KEY_PATH), { algorithm: 'HS256', issuer: 'api-svc-personal', audience: 'uttec-dual', subject: '1' })
  r = await get('/sesion', hs); check('HS256 firmado con la llave pública (confusión de algoritmo) 401', ...st(r, 401))
  r = await get('/sesion', firmar({ rol: 'ENLACE_DUAL' }, { subject: '1' })); check('sin id_persona 401', ...st(r, 401))

  console.log('— req.user por rol')
  r = await get('/sesion', enlace)
  check('enlace 200', ...st(r, 200))
  check('enlace: rol, permisos e id_personal_dual', r.json?.rol === 'ENLACE_DUAL' && r.json?.permisos?.includes('catalogos:administrar') && r.json?.id_personal_dual === 1 && r.json?.id_alumno === null && r.json?.tiene_perfil_alumno === null)
  r = await get('/sesion', mentorUe); check('mentor UE trae id_empresa', r.status === 200 && r.json?.id_empresa === 7)
  r = await get('/sesion', alumno(PERSONA_CON_PERFIL))
  check('alumno con perfil: id_alumno resuelto', r.status === 200 && r.json?.id_alumno === conPerfil.id_alumno && r.json?.tiene_perfil_alumno === true, r.txt)
  r = await get('/sesion', alumno(PERSONA_SIN_PERFIL))
  check('alumno sin perfil: id_alumno null', r.status === 200 && r.json?.id_alumno === null && r.json?.tiene_perfil_alumno === false, r.txt)
  r = await get('/sesion', alumno(PERSONA_DUPLICADA)); check('alumno con dos perfiles 409', ...st(r, 409))

  console.log('— estado de la cuenta en personal')
  const token = (sub, rol = 'ENLACE_DUAL', permisos = ['catalogos:administrar']) => firmar({ id_persona: sub, rol, permisos }, { subject: String(sub) })
  cuentas.set(50, { activo: false, rol: 'ENLACE_DUAL', permisos: [] })
  r = await get('/sesion', token(50)); check('cuenta desactivada en personal 401', ...st(r, 401))
  r = await get('/sesion', token(51)); check('cuenta que personal no conoce 401', ...st(r, 401))
  cuentas.set(60, activa('MENTOR_ACADEMICO', ['historial:ver']))
  r = await get('/sesion', token(60, 'ENLACE_DUAL', ['catalogos:administrar', 'personas:administrar']))
  check('rol y permisos vigentes de personal, no los del token', r.status === 200 && r.json?.rol === 'MENTOR_ACADEMICO' && r.json?.permisos?.join() === 'historial:ver', r.txt)

  cuentas.set(70, activa('ENLACE_DUAL', ['catalogos:administrar']))
  await get('/sesion', token(70)); await get('/sesion', token(70)); await get('/sesion', token(70))
  check('caché: 3 peticiones seguidas = 1 consulta a personal', llamadas.get(70) === 1, `(consultas: ${llamadas.get(70)})`)
  cuentas.set(70, { ...cuentas.get(70), activo: false })
  r = await get('/sesion', token(70)); check('recién desactivada: sigue entrando mientras dura el caché', ...st(r, 200))
  await esperar(CACHE_MS + 200)
  r = await get('/sesion', token(70)); check('al vencer el caché la cuenta desactivada recibe 401', ...st(r, 401))

  console.log('— catálogo de programas (público)')
  r = await get('/auth/programas')
  check('GET /auth/programas sin token 200', ...st(r, 200))
  check('incluye los programas activos con id, nombre y versión', r.json?.some((p) => p.id === idPrograma && p.nombre_carrera === 'Programa de prueba' && p.version === '2024'))
  check('no incluye los inactivos', !r.json?.some((p) => p.id === idProgramaInactivo))

  console.log('— perfil académico del alumno')
  const nuevo = alumno(NUEVO)
  r = await get('/alumno/perfil', nuevo); check('GET /alumno/perfil sin perfil 404', ...st(r, 404))
  r = await post('/alumno/perfil', nuevo, { id_programa: idPrograma, cuatrimestre_actual: 0 }); check('cuatrimestre 0 → 400', ...st(r, 400))
  r = await post('/alumno/perfil', nuevo, { id_programa: idPrograma, cuatrimestre_actual: 12 }); check('cuatrimestre 12 → 400', ...st(r, 400))
  r = await post('/alumno/perfil', nuevo, { id_programa: idPrograma, cuatrimestre_actual: 2 }); check('plan 2024 con cuatrimestre 2 (permitido 3º a 8º) → 400', r.status === 400 && /3º y 8º/.test(r.json?.error ?? ''), r.txt)
  r = await post('/alumno/perfil', nuevo, { id_programa: 'x', cuatrimestre_actual: 3 }); check('programa no numérico → 400', ...st(r, 400))
  r = await post('/alumno/perfil', nuevo, { id_programa: 999999, cuatrimestre_actual: 3 }); check('programa inexistente → 400', ...st(r, 400))
  r = await post('/alumno/perfil', nuevo, { id_programa: idProgramaInactivo, cuatrimestre_actual: 3 }); check('programa inactivo → 400', ...st(r, 400))
  r = await post('/alumno/perfil', nuevo, { id_programa: idPrograma, cuatrimestre_actual: '3', matricula: 'HACK-9999' })
  check('POST /alumno/perfil 201', ...st(r, 201))
  check('la matrícula sale de personal (id_externo), no del body', r.json?.matricula === 'PRUEBA-0010', r.txt)
  check('cuatrimestre inicial = actual, estatus ACTIVO, sin asignación', r.json?.cuatrimestre_inicial === 3 && r.json?.cuatrimestre_actual === 3 && r.json?.estatus === 'ACTIVO' && r.json?.asignado === false, r.txt)
  r = await post('/alumno/perfil', nuevo, { id_programa: idPrograma, cuatrimestre_actual: 3 }); check('segundo POST → 409', ...st(r, 409))
  r = await get('/alumno/perfil', nuevo)
  check('GET /alumno/perfil 200 con programa', r.status === 200 && r.json?.nombre_carrera === 'Programa de prueba' && r.json?.version === '2024', r.txt)
  r = await get('/sesion', nuevo); check('/sesion ya reporta tiene_perfil_alumno', r.json?.tiene_perfil_alumno === true)
  r = await get('/alumno/perfil', enlace); check('el Enlace no usa /alumno/perfil (403)', ...st(r, 403))
  r = await post('/alumno/perfil', alumno(SIN_MATRICULA), { id_programa: idPrograma, cuatrimestre_actual: 3 }); check('cuenta sin matrícula en personal → 409', ...st(r, 409))
  r = await post('/alumno/perfil', alumno(MATRICULA_OCUPADA), { id_programa: idPrograma, cuatrimestre_actual: 3 })
  check('matrícula que ya tiene otro perfil → 409 con mensaje claro', r.status === 409 && /matrícula/.test(r.json?.error ?? ''), r.txt)

  console.log('— /enlace/alumnos')
  const enlaceSinPermiso = firmar({ id_persona: 3, rol: 'ENLACE_DUAL', permisos: [] }, { subject: '3' })
  r = await get('/enlace/alumnos', mentorUe); check('mentor UE → 403', ...st(r, 403))
  r = await get('/enlace/alumnos', enlaceSinPermiso); check('Enlace sin personas:administrar → 403', ...st(r, 403))
  r = await get('/enlace/alumnos', enlace)
  check('GET /enlace/alumnos 200 con datos académicos e id_persona', r.status === 200 && r.json?.some((a) => a.id_persona === NUEVO && a.matricula === 'PRUEBA-0010' && a.nombre_carrera === 'Programa de prueba' && a.asignado === false), r.txt.slice(0, 200))
  r = await post('/enlace/alumnos', enlace, { id_persona: DE_ENLACE, id_programa: idPrograma, cuatrimestre_actual: 3 })
  check('POST /enlace/alumnos 201 con la matrícula de personal', r.status === 201 && r.json?.matricula === 'PRUEBA-0020', r.txt)
  r = await post('/enlace/alumnos', enlace, { id_persona: MENTOR, id_programa: idPrograma, cuatrimestre_actual: 3 }); check('persona que no es alumno → 409', ...st(r, 409))
  r = await post('/enlace/alumnos', enlace, { id_persona: 900_099, id_programa: idPrograma, cuatrimestre_actual: 3 }); check('persona que personal no conoce → 404', ...st(r, 404))
  r = await post('/enlace/alumnos', enlace, { id_persona: 'abc', id_programa: idPrograma, cuatrimestre_actual: 3 }); check('id_persona inválido → 400', ...st(r, 400))

  console.log('— unidades económicas: alta y estatus (Enlace)')
  r = await get('/enlace/empresas', mentorUe); check('mentor UE → 403', ...st(r, 403))
  r = await post('/enlace/empresas', mentorUe, { razon_social: 'X' }); check('mentor UE no da de alta empresas (403)', ...st(r, 403))
  r = await post('/enlace/empresas', enlace, { razon_social: '  ' }); check('sin razón social → 400', ...st(r, 400))
  r = await post('/enlace/empresas', enlace, { razon_social: 'Empresa de prueba', cupo_total_alumno: '5', monto: '1500.5', telefono: '5550001111', direccion: 'Calle 1' })
  check('POST /enlace/empresas 201', ...st(r, 201))
  const emp = r.json
  if (emp?.id_empresa) empresasCreadas.push(emp.id_empresa)
  check('el alta del Enlace solo guarda la razón social (activa, sin cupo ni datos)', emp?.razon_social === 'Empresa de prueba' && emp?.activo === true &&
    emp?.cupo_total_alumno === 0 && emp?.cupo_actual === 0 && emp?.telefono === null && emp?.direccion === null && emp?.monto === null, r.txt)
  // El Enlace ya no modifica la información de la empresa ni sus iniciativas (rutas retiradas → 404)
  r = await put(`/enlace/empresas/${emp.id_empresa}`, enlace, { razon_social: 'X' }); check('PUT /enlace/empresas/:id ya no existe (404)', ...st(r, 404))
  r = await post(`/enlace/empresas/${emp.id_empresa}/iniciativas`, enlace, { nombre_proyecto: 'P' }); check('el Enlace no crea iniciativas (404)', ...st(r, 404))
  r = await put('/enlace/iniciativas/1', enlace, { nombre_proyecto: 'P' }); check('el Enlace no modifica iniciativas (404)', ...st(r, 404))
  r = await del('/enlace/iniciativas/1', enlace); check('el Enlace no borra iniciativas (404)', ...st(r, 404))
  r = await put(`/enlace/empresas/${emp.id_empresa}/estatus`, enlace, {}); check('estatus sin activo → 400', ...st(r, 400))
  r = await put(`/enlace/empresas/${emp.id_empresa}/estatus`, enlace, { activo: 'si' }); check('activo no booleano → 400', ...st(r, 400))
  r = await put('/enlace/empresas/999999/estatus', enlace, { activo: false }); check('estatus de empresa inexistente → 404', ...st(r, 404))
  r = await put(`/enlace/empresas/${emp.id_empresa}/estatus`, mentorUe, { activo: false }); check('mentor UE no cambia el estatus (403)', ...st(r, 403))

  console.log('— unidades económicas: información e iniciativas (Unidad Económica)')
  const ueEmp = ue(emp.id_empresa)
  r = await get('/mentor-ue/empresa', enlace); check('el Enlace no usa las rutas de la UE (403)', ...st(r, 403))
  r = await get('/mentor-ue/empresa', alumno(PERSONA_CON_PERFIL)); check('alumno → 403', ...st(r, 403))
  r = await get('/mentor-ue/empresa', ue(null)); check('mentor UE sin empresa vinculada → 409', ...st(r, 409))
  r = await get('/mentor-ue/empresa', ue(999999)); check('empresa del token inexistente → 404', ...st(r, 404))
  r = await get('/mentor-ue/empresa', ueEmp); check('GET /mentor-ue/empresa 200 con iniciativas vacías', r.status === 200 && r.json?.id_empresa === emp.id_empresa && Array.isArray(r.json?.iniciativas) && r.json.iniciativas.length === 0, r.txt)
  r = await get('/mentor-ue/contactos', enlace); check('solo la UE ve y modifica sus contactos (403)', ...st(r, 403))
  r = await put('/mentor-ue/contactos', alumno(PERSONA_CON_PERFIL), {}); check('alumno no modifica contactos (403)', ...st(r, 403))
  r = await get('/mentor-ue/contactos', ue(null)); check('contactos sin empresa vinculada → 409', ...st(r, 409))
  r = await get('/mentor-ue/contactos', ueEmp); check('contactos sin capturar: null', r.status === 200 && r.json?.responsable === null, r.txt)
  r = await put('/mentor-ue/contactos', ueEmp, { responsable: { telefono: '555' } }); check('contacto sin nombre → 400', ...st(r, 400))
  r = await put('/mentor-ue/contactos', ueEmp, { responsable: { nombre_completo: 'Ana', correo: 'ana' } }); check('correo de contacto inválido → 400', ...st(r, 400))
  const contacto = { grado_academico: 'Mtra.', nombre_completo: 'Ana Ruiz', telefono: '5550002222', correo: 'ana@ejemplo.test' }
  r = await put('/mentor-ue/contactos', ueEmp, { responsable: contacto })
  check('PUT /mentor-ue/contactos guarda al responsable', r.status === 200 && JSON.stringify(r.json) === JSON.stringify({ responsable: contacto }), r.txt)
  r = await put('/mentor-ue/contactos', ueEmp, { responsable: { ...contacto, telefono: '5550003333' } }); check('actualiza al responsable', r.status === 200 && r.json?.responsable?.telefono === '5550003333', r.txt)
  for (const [caso, malo] of [['teléfono sin 10 dígitos', { telefono: '555' }], ['nombre con números', { nombre_completo: 'Ana Ruiz 2' }], ['nombre sin apellido', { nombre_completo: 'Ana' }], ['grado con números', { grado_academico: '123' }]]) {
    r = await put('/mentor-ue/contactos', ueEmp, { responsable: { ...contacto, ...malo } }); check(`responsable: ${caso} → 400`, ...st(r, 400))
  }
  r = await put('/mentor-ue/contactos', ueEmp, { responsable: { nombre_completo: '' } }); check('vacío: se quita', r.status === 200 && r.json?.responsable === null, r.txt)
  r = await put('/mentor-ue/empresa', ueEmp, { razon_social: '  ' }); check('UE sin razón social → 400', ...st(r, 400))
  r = await put('/mentor-ue/empresa', ueEmp, { razon_social: 'Empresa de prueba', cupo_total_alumno: -1 }); check('cupo negativo → 400', ...st(r, 400))
  const putEmp = (x) => put('/mentor-ue/empresa', ueEmp, { razon_social: 'Empresa de prueba', cupo_total_alumno: 5, ...x })
  r = await putEmp({ cupo_total_alumno: 11 }); check('cupo mayor a 10 → 400', r.status === 400 && /máximo 10/.test(r.json?.error ?? ''), r.txt)
  r = await putEmp({ cupo_total_alumno: 10 }); check('cupo de 10 se acepta', r.status === 200 && r.json?.cupo_total_alumno === 10, r.txt)
  r = await putEmp({ apoyos: ['BECA'] }); check('tipo de apoyo desconocido → 400', ...st(r, 400))
  r = await putEmp({ apoyos: ['NINGUNO', 'COMEDOR'] }); check('ninguno con otro apoyo → 400', ...st(r, 400))
  r = await putEmp({ apoyos: ['OTRO'], apoyo_otro: ' ' }); check('otro apoyo sin especificar → 400', ...st(r, 400))
  r = await putEmp({ apoyos: ['OTRO', 'ECONOMICO', 'TRANSPORTE'], apoyo_otro: 'Uniforme', monto: '900' })
  check('varios apoyos se guardan como texto', r.status === 200 && r.json?.apoyos === 'Transporte, Económico, Otro: Uniforme' && Number(r.json?.monto) === 900, r.txt)
  r = await putEmp({ apoyos: ['NINGUNO'], monto: '900' }); check('ninguno: el monto queda vacío (N/A)', r.status === 200 && r.json?.apoyos === 'Ninguno' && r.json?.monto === null, r.txt)
  r = await put('/mentor-ue/empresa', ueEmp, { razon_social: 'Empresa de prueba', cupo_total_alumno: '5', monto: '1500.5', telefono: '5550001111', activo: false })
  check('PUT /mentor-ue/empresa 200: todo el cupo libre; la UE no puede desactivarse', r.status === 200 && r.json?.cupo_actual === 5 && Number(r.json?.monto) === 1500.5 &&
    r.json?.telefono === '5550001111' && r.json?.activo === true, r.txt)

  r = await post('/mentor-ue/iniciativas', enlace, { nombre_proyecto: 'P' }); check('el Enlace no crea iniciativas por la ruta de la UE (403)', ...st(r, 403))
  r = await post('/mentor-ue/iniciativas', ue(999999), { nombre_proyecto: 'P' }); check('iniciativa en empresa inexistente → 404', ...st(r, 404))
  r = await post('/mentor-ue/iniciativas', ueEmp, { nombre_proyecto: 'P', fecha_inicio: '2026-09-01', fecha_fin: '2026-08-01' }); check('fecha fin antes de inicio → 400', ...st(r, 400))
  r = await post('/mentor-ue/iniciativas', ueEmp, { nombre_proyecto: 'P', fecha_inicio: '2026-02-30' }); check('fecha imposible → 400', ...st(r, 400))
  r = await post('/mentor-ue/iniciativas', ueEmp, { nombre_proyecto: 'Proyecto usado', cupo_por_iniciativa: 2, fecha_inicio: '2026-09-01', fecha_fin: '2026-12-15' })
  check('POST /mentor-ue/iniciativas 201 en su empresa', r.status === 201 && r.json?.id_empresa === emp.id_empresa, r.txt)
  const iniUsada = r.json
  r = await post('/mentor-ue/iniciativas', ueEmp, { nombre_proyecto: 'Proyecto libre', id_empresa: 999999 })
  const iniLibre = r.json
  check('cupo por iniciativa por defecto 1; id_empresa del cuerpo se ignora', iniLibre?.cupo_por_iniciativa === 1 && iniLibre?.id_empresa === emp.id_empresa, r.txt)
  r = await put(`/mentor-ue/iniciativas/${iniLibre.id_iniciativa_empresa}`, ueEmp, { nombre_proyecto: 'Proyecto libre v2', cupo_por_iniciativa: 3 })
  check('PUT /mentor-ue/iniciativas/:id 200', r.status === 200 && r.json?.nombre_proyecto === 'Proyecto libre v2' && r.json?.cupo_por_iniciativa === 3, r.txt)
  r = await put('/mentor-ue/iniciativas/999999', ueEmp, { nombre_proyecto: 'X' }); check('PUT iniciativa inexistente → 404', ...st(r, 404))
  r = await put(`/mentor-ue/iniciativas/${iniLibre.id_iniciativa_empresa}`, ue(999999), { nombre_proyecto: 'Ajena' }); check('otra UE no modifica la iniciativa (404)', ...st(r, 404))
  r = await del(`/mentor-ue/iniciativas/${iniLibre.id_iniciativa_empresa}`, ue(999999)); check('otra UE no borra la iniciativa (404)', ...st(r, 404))

  // Una asignación activa en la empresa (directo en la BD: las asignaciones aún no se migran)
  await db.query(`INSERT INTO asignacion (id_alumno, id_empresa, id_cat_programa_educativo, id_iniciativa_empresa) VALUES ($1, $2, $3, $4)`,
    [conPerfil.id_alumno, emp.id_empresa, idPrograma, iniUsada.id_iniciativa_empresa])
  r = await put('/mentor-ue/empresa', ueEmp, { razon_social: 'Empresa de prueba SA', cupo_total_alumno: 4 })
  check('PUT de la UE recalcula el cupo libre con las asignaciones activas (4 - 1 = 3)', r.status === 200 && r.json?.cupo_actual === 3 && r.json?.razon_social === 'Empresa de prueba SA', r.txt)
  r = await put('/mentor-ue/empresa', ueEmp, { razon_social: 'Empresa de prueba SA', cupo_total_alumno: 0 })
  check('el cupo libre nunca queda negativo', r.json?.cupo_actual === 0, r.txt)
  r = await put(`/enlace/empresas/${emp.id_empresa}/estatus`, enlace, { activo: false })
  check('el Enlace desactiva la empresa sin tocar sus datos', r.status === 200 && r.json?.activo === false && r.json?.razon_social === 'Empresa de prueba SA' && r.json?.cupo_actual === 0, r.txt)
  r = await get('/enlace/alumnos', enlace); check('el alumno con asignación activa aparece como asignado', r.json?.some((a) => a.id_persona === PERSONA_CON_PERFIL && a.asignado === true))

  r = await del(`/mentor-ue/iniciativas/${iniUsada.id_iniciativa_empresa}`, ueEmp); check('borrar iniciativa con asignaciones → 409', ...st(r, 409))
  r = await del(`/mentor-ue/iniciativas/${iniLibre.id_iniciativa_empresa}`, ueEmp); check('borrar iniciativa sin uso 200', ...st(r, 200))
  r = await del(`/mentor-ue/iniciativas/${iniLibre.id_iniciativa_empresa}`, ueEmp); check('borrarla otra vez → 404', ...st(r, 404))
  r = await get('/enlace/empresas', enlace)
  const listada = r.json?.find((e) => e.id_empresa === emp.id_empresa)
  check('GET /enlace/empresas trae las iniciativas anidadas', r.status === 200 && listada?.iniciativas?.length === 1 && listada.iniciativas[0].nombre_proyecto === 'Proyecto usado', r.txt.slice(0, 200))
  r = await get('/mentor-ue/empresa', ueEmp)
  check('GET /mentor-ue/empresa trae solo sus iniciativas', r.status === 200 && r.json?.iniciativas?.length === 1 && r.json.iniciativas[0].id_iniciativa_empresa === iniUsada.id_iniciativa_empresa, r.txt.slice(0, 200))

  console.log('— catálogo y solicitudes del alumno')
  // Alta por el Enlace (razón social) y el resto de la información por la propia Unidad Económica
  const crearEmp = async (body) => {
    const alta = (await post('/enlace/empresas', enlace, { razon_social: body.razon_social })).json
    empresasCreadas.push(alta.id_empresa)
    return (await put('/mentor-ue/empresa', ue(alta.id_empresa), body)).json
  }
  const crearIni = async (idEmpresa, body) => (await post('/mentor-ue/iniciativas', ue(idEmpresa), body)).json
  const emp2 = await crearEmp({ razon_social: 'Empresa dos (prueba)', cupo_total_alumno: 3 })
  const emp3 = await crearEmp({ razon_social: 'Empresa sin cupo (prueba)', cupo_total_alumno: 0 })
  const ini2 = await crearIni(emp2.id_empresa, { nombre_proyecto: 'Iniciativa libre', cupo_por_iniciativa: 2 })
  const iniLlena = await crearIni(emp2.id_empresa, { nombre_proyecto: 'Iniciativa llena', cupo_por_iniciativa: 1 })
  const alumnoDeEnlace = (await db.one('SELECT id_alumno FROM alumno WHERE id_persona = $1', [DE_ENLACE])).id_alumno
  await db.query(`INSERT INTO asignacion (id_alumno, id_empresa, id_cat_programa_educativo, id_iniciativa_empresa, id_mentor_ue) VALUES ($1, $2, $3, $4, 77)`,
    [alumnoDeEnlace, emp2.id_empresa, idPrograma, iniLlena.id_iniciativa_empresa])
  const deEnlace = alumno(DE_ENLACE)

  r = await get('/alumno/catalogo', nuevo)
  const enCat = r.json?.find((e) => e.id_empresa === emp2.id_empresa)
  check('GET /alumno/catalogo 200 con iniciativas y su cupo libre', r.status === 200 && enCat?.iniciativas?.find((i) => i.id_iniciativa_empresa === iniLlena.id_iniciativa_empresa)?.cupo_disponible === 0 &&
    enCat.iniciativas.find((i) => i.id_iniciativa_empresa === ini2.id_iniciativa_empresa)?.cupo_disponible === 2, r.txt.slice(0, 200))
  check('el catálogo no muestra empresas inactivas', !r.json?.some((e) => e.id_empresa === emp.id_empresa))
  r = await get('/alumno/catalogo', deEnlace); check('con asignación activa el catálogo llega vacío', r.status === 200 && r.json?.length === 0, r.txt.slice(0, 200))
  r = await get('/alumno/catalogo', mentorUe); check('mentor UE no ve el catálogo del alumno (403)', ...st(r, 403))
  r = await get('/alumno/solicitudes', alumno(PERSONA_SIN_PERFIL)); check('solicitudes sin perfil académico → 409', ...st(r, 409))

  r = await post('/alumno/solicitudes', nuevo, { id_empresa: 'x' }); check('id_empresa inválido → 400', ...st(r, 400))
  r = await post('/alumno/solicitudes', nuevo, { id_empresa: emp.id_empresa }); check('empresa inactiva → 404', ...st(r, 404))
  r = await post('/alumno/solicitudes', nuevo, { id_empresa: emp3.id_empresa }); check('empresa sin cupo → 409', ...st(r, 409))
  r = await post('/alumno/solicitudes', nuevo, { id_empresa: emp3.id_empresa, id_iniciativa_empresa: ini2.id_iniciativa_empresa }); check('iniciativa de otra empresa → 400 o 409', [400, 409].includes(r.status), r.txt)
  r = await post('/alumno/solicitudes', nuevo, { id_empresa: emp2.id_empresa, id_iniciativa_empresa: iniLlena.id_iniciativa_empresa }); check('iniciativa sin cupo → 409', ...st(r, 409))
  r = await post('/alumno/solicitudes', nuevo, { id_empresa: emp2.id_empresa, id_iniciativa_empresa: ini2.id_iniciativa_empresa, notas: 'Me interesa' })
  check('POST /alumno/solicitudes 201 PENDIENTE', r.status === 201 && r.json?.estatus === 'PENDIENTE' && r.json?.notas === 'Me interesa', r.txt)
  const sol1 = r.json
  r = await post('/alumno/solicitudes', nuevo, { id_empresa: emp2.id_empresa }); check('segunda solicitud abierta → 409', ...st(r, 409))
  r = await post('/alumno/solicitudes', deEnlace, { id_empresa: emp2.id_empresa }); check('alumno con asignación activa → 409', r.status === 409 && /asignada/.test(r.json?.error ?? ''), r.txt)

  r = await del(`/alumno/solicitudes/${sol1.id_solicitud}`, deEnlace); check('cancelar la solicitud de otro alumno → 404', ...st(r, 404))
  r = await del(`/alumno/solicitudes/${sol1.id_solicitud}`, nuevo); check('cancelar la propia 200 CANCELADA', r.status === 200 && r.json?.estatus === 'CANCELADA', r.txt)
  r = await del(`/alumno/solicitudes/${sol1.id_solicitud}`, nuevo); check('cancelarla otra vez → 404', ...st(r, 404))

  const simultaneas = await Promise.all(Array.from({ length: 5 }, () => post('/alumno/solicitudes', nuevo, { id_empresa: emp2.id_empresa })))
  check('5 solicitudes simultáneas: solo una se crea (sin índice único en el DDL)', simultaneas.filter((x) => x.status === 201).length === 1 && simultaneas.filter((x) => x.status === 409).length === 4,
    `(${simultaneas.map((x) => x.status).join(',')})`)
  const sol2 = simultaneas.find((x) => x.status === 201)?.json
  r = await get('/alumno/solicitudes', nuevo)
  check('GET /alumno/solicitudes con empresa y proyecto, la más reciente primero', r.status === 200 && r.json?.[0]?.id_solicitud === sol2?.id_solicitud && r.json?.[1]?.nombre_proyecto === 'Iniciativa libre' && r.json?.[1]?.empresa === 'Empresa dos (prueba)', r.txt.slice(0, 200))

  console.log('— solicitudes del Enlace')
  r = await get('/enlace/solicitudes', mentorUe); check('mentor UE → 403', ...st(r, 403))
  r = await get('/enlace/solicitudes', enlaceSinPermiso); check('Enlace sin solicitudes:gestionar → 403', ...st(r, 403))
  r = await get('/enlace/solicitudes?estatus=XYZ', enlace); check('estatus de filtro inválido → 400', ...st(r, 400))
  r = await get('/enlace/solicitudes?estatus=PENDIENTE', enlace)
  const vista = r.json?.find((x) => x.id_solicitud === sol2?.id_solicitud)
  check('GET /enlace/solicitudes con nombre del alumno (personal), matrícula y programa', r.status === 200 && vista?.alumno?.nombre_completo === 'Alumno Nuevo Prueba' && vista?.matricula === 'PRUEBA-0010' && vista?.nombre_carrera === 'Programa de prueba', r.txt.slice(0, 200))
  check('el filtro por estatus funciona y no se expone el rol interno', r.json?.every((x) => x.estatus === 'PENDIENTE') && vista && !('rol' in (vista.alumno ?? {})))
  r = await put('/enlace/solicitudes/999999', enlace, { estatus: 'ACEPTADA' }); check('PUT solicitud inexistente → 404', ...st(r, 404))
  r = await put(`/enlace/solicitudes/${sol2.id_solicitud}`, enlace, { estatus: 'ARCHIVADA' }); check('PUT estatus inválido → 400', ...st(r, 400))
  r = await put(`/enlace/solicitudes/${sol2.id_solicitud}`, enlace, { estatus: 'EN_PROCESO' }); check('PUT EN_PROCESO 200', r.status === 200 && r.json?.estatus === 'EN_PROCESO' && r.json?.fecha_actualizacion, r.txt)
  r = await put(`/enlace/solicitudes/${sol1.id_solicitud}`, enlace, { estatus: 'PENDIENTE' }); check('reabrir otra mientras hay una abierta → 409', ...st(r, 409))

  console.log('— alumnos sin asignar')
  r = await get('/enlace/alumnos-sin-asignar', enlace)
  const sinAsig = r.json?.find((x) => x.id_persona === NUEVO)
  check('GET /enlace/alumnos-sin-asignar 200 con nombre y la empresa que pidió', r.status === 200 && sinAsig?.alumno?.nombre_completo === 'Alumno Nuevo Prueba' && sinAsig?.empresa_solicitada === emp2.id_empresa, r.txt.slice(0, 200))
  check('incluye su solicitud abierta y el dictamen PENDIENTE (aún no puede asignarse)', sinAsig?.id_solicitud === sol2.id_solicitud && sinAsig?.estatus_solicitud === 'EN_PROCESO' && sinAsig?.dictamen?.estatus === 'PENDIENTE' && /Faltan 5/.test(sinAsig?.dictamen?.motivo ?? ''), JSON.stringify(sinAsig))
  check('no incluye a quien ya tiene asignación activa', !r.json?.some((x) => x.id_persona === DE_ENLACE || x.id_persona === PERSONA_CON_PERFIL))
  r = await get('/enlace/alumnos-sin-asignar', mentorUe); check('mentor UE → 403', ...st(r, 403))

  console.log('— paneles')
  r = await get('/alumno/dashboard', alumno(PERSONA_SIN_PERFIL)); check('panel del alumno sin perfil → 409', ...st(r, 409))
  r = await get('/alumno/dashboard', deEnlace)
  check('panel con asignación: empresa, proyecto y mentor UE desde personal', r.status === 200 && r.json?.asignacion?.empresa === 'Empresa dos (prueba)' && r.json?.asignacion?.proyecto === 'Iniciativa llena' &&
    r.json?.asignacion?.mentor_ue?.nombre_completo === 'Mentor UE Prueba' && r.json?.asignacion?.mentor_academico === null && r.json?.materias === 0 && Array.isArray(r.json?.formatos), r.txt.slice(0, 300))
  check('el mentor no expone el rol interno', r.json?.asignacion?.mentor_ue && !('rol' in r.json.asignacion.mentor_ue))
  r = await get('/alumno/dashboard', nuevo)
  check('panel sin asignación: asignacion null y su última solicitud', r.status === 200 && r.json?.asignacion === null && r.json?.solicitud?.id_solicitud === sol2.id_solicitud && r.json?.solicitud?.empresa === 'Empresa dos (prueba)', r.txt.slice(0, 200))
  r = await get('/enlace/dashboard', enlaceSinPermiso); check('panel del Enlace sin dashboard:ver → 403', ...st(r, 403))
  r = await get('/enlace/dashboard', enlace)
  const abiertasBd = (await db.one(`SELECT COUNT(*)::int AS n FROM solicitud_interes WHERE estatus IN ('PENDIENTE','EN_PROCESO')`)).n
  const claves = ['alumnos_sin_asignar', 'empresas_con_cupo', 'formatos_en_revision', 'solicitudes_abiertas', 'evaluaciones_total', 'evaluaciones_completadas']
  check('GET /enlace/dashboard 200 con los seis indicadores enteros', r.status === 200 && claves.every((k) => Number.isInteger(r.json?.[k])), r.txt)
  check('solicitudes_abiertas coincide con la BD', r.json?.solicitudes_abiertas === abiertasBd, `(${r.json?.solicitudes_abiertas} vs ${abiertasBd})`)

  console.log('— programas y asignaturas')
  r = await get('/enlace/programas', enlace)
  check('GET /enlace/programas incluye los inactivos', r.status === 200 && r.json?.some((p) => p.id_cat_programa_educativo === idProgramaInactivo))
  r = await post('/enlace/programas', enlace, { division: 'TIC', nombre_carrera: 'Prog X', duracion: 4, version: '2019' }); check('versión fuera de 2020/2024 → 400', ...st(r, 400))
  r = await post('/enlace/programas', enlace, { division: 'TIC', nombre_carrera: 'Prog X', duracion: 4, version: '2020' }); check('versión 2020 con duración distinta de 5 → 400', ...st(r, 400))
  r = await post('/enlace/programas', enlace, { division: 'TIC', nombre_carrera: 'Prog X', duracion: 6, version: '2024' }); check('versión 2024 con duración distinta de 8 → 400', ...st(r, 400))
  r = await post('/enlace/programas', enlace, { division: 'TIC', nombre_carrera: 'Programa nuevo (prueba)', duracion: 5, version: 2020 })
  check('POST /enlace/programas 201 (duración y versión numéricas se guardan como texto)', r.status === 201 && r.json?.version === '2020' && r.json?.duracion === '5' && r.json?.activo === true, r.txt)
  const progNuevo = r.json
  if (progNuevo?.id_cat_programa_educativo) programasCreados.push(progNuevo.id_cat_programa_educativo)
  r = await put(`/enlace/programas/${progNuevo.id_cat_programa_educativo}`, enlace, { ...progNuevo, activo: false })
  check('PUT programa: se puede desactivar', r.status === 200 && r.json?.activo === false, r.txt)
  r = await put('/enlace/programas/999999', enlace, { division: 'A', nombre_carrera: 'B', duracion: 8, version: '2024' }); check('PUT programa inexistente → 404', ...st(r, 404))
  r = await post('/enlace/asignaturas', enlace, { nombre: 'X', clave: 'X1', ambito_evaluacion: 'UE', id_cat_programa_educativo: progNuevo.id_cat_programa_educativo }); check('asignatura en programa inactivo → 400', ...st(r, 400))
  r = await post('/enlace/asignaturas', enlace, { nombre: 'Sin clave', ambito_evaluacion: 'UE', id_cat_programa_educativo: idPrograma }); check('asignatura sin clave → 400', ...st(r, 400))
  r = await post('/enlace/asignaturas', enlace, { nombre: 'Sin ámbito', clave: 'SA-1', id_cat_programa_educativo: idPrograma }); check('asignatura sin ámbito IE/UE → 400', ...st(r, 400))
  r = await post('/enlace/asignaturas', enlace, { nombre: 'Ámbito raro', clave: 'SA-2', ambito_evaluacion: 'XX', id_cat_programa_educativo: idPrograma }); check('ámbito distinto de IE/UE → 400', ...st(r, 400))
  const mat1 = (await post('/enlace/asignaturas', enlace, { nombre: 'Materia uno', clave: 'PR-01', ubicacion: 7, horas_totales: '60', ambito_evaluacion: 'UE', id_cat_programa_educativo: idPrograma })).json
  const mat2 = (await post('/enlace/asignaturas', enlace, { nombre: 'Materia dos', clave: 'PR-02', ubicacion: '7', ambito_evaluacion: 'ie', id_cat_programa_educativo: idPrograma })).json
  // Evidencia o producto (migración 004): el programa de prueba es versión 2024, reporte técnico solo en el 10º
  r = await post('/enlace/asignaturas', enlace, { nombre: 'Evidencia rara', clave: 'EV-0', ubicacion: '7', ambito_evaluacion: 'IE', evidencia: 'VIDEO', id_cat_programa_educativo: idPrograma }); check('evidencia distinta de portafolio/reporte → 400', ...st(r, 400))
  r = await post('/enlace/asignaturas', enlace, { nombre: 'Reporte fuera de lugar', clave: 'EV-1', ubicacion: '7', ambito_evaluacion: 'IE', evidencia: 'REPORTE_TECNICO', id_cat_programa_educativo: idPrograma }); check('reporte técnico fuera del cuatrimestre 10 (v2024) → 400', ...st(r, 400))
  r = await post('/enlace/asignaturas', enlace, { nombre: 'Estadía', clave: 'EV-2', ubicacion: '10', ambito_evaluacion: 'IE', evidencia: 'reporte_tecnico', id_cat_programa_educativo: idPrograma })
  check('reporte técnico en el cuatrimestre 10 (v2024) 201', r.status === 201 && r.json?.evidencia === 'REPORTE_TECNICO', r.txt)
  r = await put(`/enlace/asignaturas/${r.json?.id_asignatura}`, enlace, { nombre: 'Estadía', clave: 'EV-2', ubicacion: '9', ambito_evaluacion: 'IE', evidencia: 'REPORTE_TECNICO' }); check('mover a otro cuatrimestre con reporte técnico → 400', ...st(r, 400))
  r = await put(`/enlace/asignaturas/${mat2.id_asignatura}`, enlace, { nombre: 'Materia dos', clave: 'PR-02', ubicacion: '7', ambito_evaluacion: 'IE', evidencia: 'PORTAFOLIO_EVIDENCIAS' })
  check('portafolio de evidencias en cualquier cuatrimestre 200', r.status === 200 && r.json?.evidencia === 'PORTAFOLIO_EVIDENCIAS', r.txt)
  check('POST /enlace/asignaturas 201 (ubicación y horas normalizadas)', mat1?.ubicacion === '7' && mat1?.horas_totales === 60 && mat1?.optativa === false, JSON.stringify(mat1))
  check('el ámbito se guarda en mayúsculas ("ie" → IE)', mat1?.ambito_evaluacion === 'UE' && mat2?.ambito_evaluacion === 'IE', JSON.stringify([mat1?.ambito_evaluacion, mat2?.ambito_evaluacion]))
  r = await put(`/enlace/asignaturas/${mat2.id_asignatura}`, enlace, { nombre: 'Materia dos v2', clave: 'PR-02' }); check('PUT asignatura sin ámbito → 400', ...st(r, 400))
  r = await put(`/enlace/asignaturas/${mat2.id_asignatura}`, enlace, { nombre: 'Materia dos v2', clave: 'PR-02', ubicacion: '7', optativa: true, ambito_evaluacion: 'IE' })
  check('PUT asignatura 200', r.status === 200 && r.json?.nombre === 'Materia dos v2' && r.json?.optativa === true, r.txt)
  r = await get(`/enlace/asignaturas?programa=${idPrograma}`, enlace); check('GET /enlace/asignaturas?programa= filtra por programa (EV-2, PR-01, PR-02 por clave)', r.status === 200 && r.json?.map((x) => x.clave).join() === 'EV-2,PR-01,PR-02', r.txt.slice(0, 200))
  r = await get('/enlace/asignaturas?programa=abc', enlace); check('programa inválido en el filtro → 400', ...st(r, 400))
  const matAjena = (await db.one(`INSERT INTO asignatura (nombre, clave, id_cat_programa_educativo) VALUES ('Ajena', 'AJ-1', $1) RETURNING id_asignatura`, [idProgramaInactivo])).id_asignatura

  console.log('— asignaciones')
  // La escala 2024 se necesita desde aquí: las evaluaciones de ingreso (y luego el Mentor de UE) califican con ella
  if (!(await db.one(`SELECT 1 FROM cat_escala WHERE "version" = '2024' LIMIT 1`))) {
    for (const [codigo, nombre, valor, orden] of [['E', 'Estratégico', 10, 1], ['A', 'Autónomo', 9, 2], ['B', 'Básico', 8, 3], ['R', 'Receptivo', 7, 4], ['NA', 'No Acreditado', 0, 5]]) {
      escalaInsertada.push((await db.one(`INSERT INTO cat_escala ("version", codigo, nombre, valor, orden) VALUES ('2024', $1, $2, $3, $4) RETURNING id_cat_escala`, [codigo, nombre, valor, orden])).id_cat_escala)
    }
  }
  const emp4 = await crearEmp({ razon_social: 'Empresa cuatro (prueba)', cupo_total_alumno: 1 })
  const ini4 = await crearIni(emp4.id_empresa, { nombre_proyecto: 'Iniciativa cuatro', cupo_por_iniciativa: 1 })
  personalDual.set(85, { tipo: 'MENTOR_UE', id_empresa: emp2.id_empresa, persona: { nombre_completo: 'Mentor UE Empresa Dos', rol: 'MENTOR_UE' } })
  personalDual.set(81, { tipo: 'MENTOR_UE', activo: false, id_empresa: emp2.id_empresa, persona: { nombre_completo: 'Mentor UE dado de baja', rol: 'MENTOR_UE' } })
  personalDual.set(87, { tipo: 'MENTOR_UE', id_empresa: emp2.id_empresa, persona: { nombre_completo: 'Segundo Mentor UE Empresa Dos', rol: 'MENTOR_UE' } })
  personalDual.set(86, { tipo: 'MENTOR_UE', id_empresa: emp4.id_empresa, persona: { nombre_completo: 'Mentor UE Empresa Cuatro', rol: 'MENTOR_UE' } })
  personalDual.set(82, { tipo: 'MENTOR_ACADEMICO', persona: { nombre_completo: 'Mentora Académica Uno', rol: 'MENTOR_ACADEMICO' } })
  personalDual.set(83, { tipo: 'MENTOR_ACADEMICO', persona: { nombre_completo: 'Mentor Académico Dos', rol: 'MENTOR_ACADEMICO' } })
  personalDual.set(84, { tipo: 'MENTOR_ACADEMICO', activo: false, persona: { nombre_completo: 'Inactivo', rol: 'MENTOR_ACADEMICO' } })
  const idNuevo = (await db.one('SELECT id_alumno FROM alumno WHERE id_persona = $1', [NUEVO])).id_alumno
  const idOtro = (await db.one(`INSERT INTO alumno (matricula, cuatrimestre_actual, id_cat_programa_educativo, id_persona) VALUES ('PRUEBA-0013', 6, $1, $2) RETURNING id_alumno`, [idPrograma, OTRO])).id_alumno
  const base = { id_alumno: idNuevo, id_empresa: emp2.id_empresa, id_iniciativa_empresa: ini2.id_iniciativa_empresa, cuatrimestre: 7, duracion_estancia_dual: 4, dias_asistencia: 'Lunes a viernes', horario: '9 a 15', ids_asignaturas: [mat1.id_asignatura, mat2.id_asignatura] }

  r = await post('/enlace/asignaciones', mentorUe, base); check('mentor UE no crea asignaciones (403)', ...st(r, 403))

  // Solo se asigna (y se acepta la solicitud) a un alumno APTO en sus 5 evaluaciones de ingreso (plan 2024: mínimo R)
  const TIPOS_INGRESO = ['PSICOMETRICO', 'INGLES', 'ENTREVISTA', 'RAZONAMIENTO_LOGICO_MATEMATICO', 'RECURSOS_INFORMATICOS']
  const evaluar = async (idAlumno, codigos) => {
    let ultima
    for (const [i, codigo] of codigos.entries()) ultima = await put(`/enlace/alumnos/${idAlumno}/evaluaciones-ingreso/${TIPOS_INGRESO[i]}`, enlace, { codigo })
    return ultima
  }
  r = await post('/enlace/asignaciones', enlace, base); check('alumno sin evaluaciones de ingreso → 409', r.status === 409 && /evaluaciones de ingreso/.test(r.json?.error ?? ''), r.txt)
  r = await put(`/enlace/solicitudes/${sol2.id_solicitud}`, enlace, { estatus: 'ACEPTADA' }); check('aceptar la solicitud de un alumno con evaluaciones pendientes → 409', ...st(r, 409))
  r = await get('/mentor-ue/solicitudes', ue(emp2.id_empresa)); check('con evaluaciones pendientes la empresa no ve la solicitud', r.status === 200 && !r.json?.some((x) => x.id_solicitud === sol2.id_solicitud), r.txt)
  r = await put(`/mentor-ue/solicitudes/${sol2.id_solicitud}`, ue(emp2.id_empresa), { acepta: true }); check('ni puede responderla (404)', ...st(r, 404))
  r = await put(`/enlace/solicitudes/${sol2.id_solicitud}/entrevista-ue`, enlace, { acepta: true }); check('la entrevista aceptada también exige las evaluaciones (409)', ...st(r, 409))
  r = await put(`/enlace/alumnos/${idNuevo}/evaluaciones-ingreso/PSICOMETRICO`, enlace, { codigo: 'SA' }); check('código de otra escala (2020 en plan 2024) → 400', ...st(r, 400))
  r = await put(`/enlace/alumnos/${idNuevo}/evaluaciones-ingreso/OTRO`, enlace, { codigo: 'B' }); check('tipo de evaluación inválido → 400', ...st(r, 400))
  r = await evaluar(idNuevo, ['B', 'B', 'B', 'B', 'NA'])
  check('con un NA el dictamen es NO_APTO', r.status === 200 && r.json?.dictamen?.estatus === 'NO_APTO', r.txt)
  r = await get('/enlace/alumnos-sin-asignar', enlace); check('alumnos sin asignar: el dictamen pasa a NO_APTO', r.json?.find((x) => x.id_alumno === idNuevo)?.dictamen?.estatus === 'NO_APTO', r.txt.slice(0, 200))
  // Vista de la Unidad Económica: solicitudes de su empresa
  const ueSol = ue(emp2.id_empresa)
  r = await get('/mentor-ue/solicitudes', enlace); check('solo el Mentor de UE ve las solicitudes de su empresa (403)', ...st(r, 403))
  r = await get('/mentor-ue/solicitudes', ue(emp4.id_empresa)); check('otra empresa no ve las solicitudes ajenas', r.status === 200 && r.json?.length === 0, r.txt)
  r = await get('/mentor-ue/solicitudes', ueSol); check('no apto: la empresa no ve la solicitud', r.status === 200 && !r.json?.some((x) => x.id_solicitud === sol2.id_solicitud), r.txt)
  const resp = (token, body) => put(`/mentor-ue/solicitudes/${sol2.id_solicitud}`, token, body)
  r = await resp(ue(emp4.id_empresa), { acepta: true }); check('otra empresa no responde solicitudes ajenas (404)', ...st(r, 404))
  r = await resp(ueSol, { respuesta: 'x' }); check('responder sin decisión → 400', ...st(r, 400))
  r = await resp(ueSol, { acepta: false, respuesta: ' ' }); check('cancelar sin explicar por qué → 400', ...st(r, 400))
  r = await resp(ueSol, { acepta: true }); check('la empresa no responde a un alumno no apto (404)', ...st(r, 404))
  r = await post('/enlace/asignaciones', enlace, base); check('alumno no apto → 409', r.status === 409 && /no es apto/.test(r.json?.error ?? ''), r.txt)
  r = await put(`/enlace/alumnos/${idNuevo}/evaluaciones-ingreso/RECURSOS_INFORMATICOS`, enlace, { codigo: 'R' })
  check('corregir el NA a R: APTO con promedio 7.8', r.status === 200 && r.json?.dictamen?.estatus === 'APTO' && Number(r.json?.resumen?.promedio) === 7.8, r.txt)
  r = await get('/enlace/alumnos-sin-asignar', enlace); check('alumnos sin asignar: el dictamen pasa a APTO (ya puede asignarse)', r.json?.find((x) => x.id_alumno === idNuevo)?.dictamen?.estatus === 'APTO', r.txt.slice(0, 200))
  r = await get('/mentor-ue/solicitudes?estatus=EN_PROCESO', ueSol)
  check('GET /mentor-ue/solicitudes con el alumno y sin sus evaluaciones', r.status === 200 && r.json?.length === 1 && r.json[0].id_solicitud === sol2.id_solicitud && r.json[0].alumno?.nombre_completo === 'Alumno Nuevo Prueba' && !('dictamen' in r.json[0]), r.txt)
  r = await post('/enlace/asignaciones', enlace, base); check('apto pero la empresa aún no lo acepta: asignación pendiente (409)', r.status === 409 && /Asignación pendiente/.test(r.json?.error ?? ''), r.txt)
  r = await resp(ueSol, { acepta: false, respuesta: 'Perfil distinto al proyecto' })
  check('el Mentor de UE cancela con motivo', r.status === 200 && r.json?.estatus === 'CANCELADA' && r.json?.respuesta === 'Perfil distinto al proyecto', r.txt)
  r = await get('/alumno/solicitudes', nuevo); check('el alumno ve el motivo', r.json?.find((x) => x.id_solicitud === sol2.id_solicitud)?.respuesta === 'Perfil distinto al proyecto', r.txt.slice(0, 200))
  r = await resp(ueSol, { acepta: true }); check('una solicitud ya atendida no se responde otra vez (409)', ...st(r, 409))
  r = await put(`/enlace/solicitudes/${sol2.id_solicitud}`, enlace, { estatus: 'EN_PROCESO' }); check('al reabrirla se borra la respuesta', r.status === 200 && r.json?.respuesta === null, r.txt)
  r = await resp(ueSol, { acepta: true, respuesta: 'Buen perfil' }); check('el Mentor de UE acepta', r.status === 200 && r.json?.estatus === 'ACEPTADA', r.txt)
  r = await get('/alumno/dashboard', nuevo); check('panel: aceptado y en espera de asignación', r.json?.aceptado_sin_asignar === true, r.txt.slice(0, 200))
  const entrevista = (body, token = enlace) => put(`/enlace/solicitudes/${sol2.id_solicitud}/entrevista-ue`, token, body)
  r = await entrevista({ acepta: true }, mentorUe); check('la entrevista la registra solo el Enlace (403)', ...st(r, 403))
  r = await entrevista({ acepta: false }); check('entrevista no aceptada sin motivo → 400', ...st(r, 400))
  r = await entrevista({ acepta: false, respuesta: 'No asistió' }); check('el Enlace corrige el resultado', r.status === 200 && r.json?.estatus === 'CANCELADA', r.txt)
  r = await entrevista({ acepta: true, respuesta: 'El alumno presentó su carta' }); check('el Enlace registra que fue aceptado', r.status === 200 && r.json?.estatus === 'ACEPTADA' && r.json?.id_cat_user_respuesta === 1, r.txt)
  r = await post('/alumno/solicitudes', nuevo, { id_empresa: emp2.id_empresa }); check('ya aceptado: no envía otra solicitud (409)', r.status === 409 && /Ya fuiste aceptado/.test(r.json?.error ?? ''), r.txt)
  r = await evaluar(idOtro, ['A', 'A', 'A', 'A', 'A']); check('el segundo alumno también queda APTO', r.json?.dictamen?.estatus === 'APTO', r.txt)
  r = await post('/enlace/asignaciones', enlace, { ...base, ids_asignaturas: [] }); check('sin materias → 400', ...st(r, 400))
  r = await post('/enlace/asignaciones', enlace, { ...base, cuatrimestre: 0 }); check('cuatrimestre 0 → 400', ...st(r, 400))
  r = await post('/enlace/asignaciones', enlace, { ...base, id_alumno: 999999 }); check('alumno inexistente → 404', ...st(r, 404))
  r = await post('/enlace/asignaciones', enlace, { ...base, id_empresa: emp.id_empresa, id_iniciativa_empresa: null }); check('empresa inactiva → 404', ...st(r, 404))
  r = await post('/enlace/asignaciones', enlace, { ...base, id_iniciativa_empresa: ini4.id_iniciativa_empresa }); check('iniciativa de otra empresa → 400', ...st(r, 400))
  r = await post('/enlace/asignaciones', enlace, { ...base, ids_asignaturas: [mat1.id_asignatura, matAjena] }); check('materia de otro programa → 400', ...st(r, 400))
  r = await post('/enlace/asignaciones', enlace, { ...base, id_mentor_ue: 86 }); check('Mentor de UE de otra empresa → 400', ...st(r, 400))
  r = await post('/enlace/asignaciones', enlace, { ...base, id_mentor_ue: 82 }); check('un Mentor Académico como Mentor de UE → 400', ...st(r, 400))
  r = await post('/enlace/asignaciones', enlace, { ...base, id_personal_dual: 84 }); check('Mentor Académico desactivado → 409', ...st(r, 409))
  r = await post('/enlace/asignaciones', enlace, { ...base, id_personal_dual: 999 }); check('mentor que personal no conoce → 400', ...st(r, 400))

  // Reglas de la estancia: plan 2024, alumno en 3º (idNuevo) y en 6º (idOtro)
  const falla = async (nombre, cambios, status, msj) => {
    const x = await post('/enlace/asignaciones', enlace, { ...base, ...cambios })
    check(`${nombre} → ${status}`, x.status === status && msj.test(x.json?.error ?? ''), `(status ${x.status} ${x.txt.slice(0, 160)})`)
  }
  const actualNuevo = (await db.one('SELECT cuatrimestre_actual FROM alumno WHERE id_alumno = $1', [idNuevo])).cuatrimestre_actual
  await falla('cuatrimestre igual al que cursa', { cuatrimestre: actualNuevo }, 400, /posterior/)
  await falla('cuatrimestre 11 en el plan 2024', { cuatrimestre: 11 }, 400, /termina en el 10º/)
  await falla('duración de 2 cuatrimestres', { duracion_estancia_dual: 2 }, 400, /entre 3 y 7/)
  await falla('duración de 8 cuatrimestres en el plan 2024', { duracion_estancia_dual: '8 cuatrimestres' }, 400, /entre 3 y 7/)
  await falla('duración en meses', { duracion_estancia_dual: '4 meses' }, 400, /en cuatrimestres/)
  await falla('sin duración', { duracion_estancia_dual: undefined }, 400, /en cuatrimestres/)
  await falla('materias de otro cuatrimestre', { cuatrimestre: 8 }, 400, /no son del 8º/)
  await falla('otro Mentor de UE de la misma empresa', { id_mentor_ue: 87 }, 400, /no se puede elegir/)
  const { validarEstanciaPorPlan } = await import('../src/funciones/validaciones/asignaciones.js')
  const valida = (version, n) => { try { validarEstanciaPorPlan({ cuatrimestre: 7, cuatrimestres_estancia: n }, { cuatrimestre_actual: 6, version }); return true } catch { return false } }
  check('duraciones válidas: 3 a 5 (2020) y 3 a 7 (2024)', [2, 3, 5, 6].map((n) => valida('2020', n)).join() === 'false,true,true,false' && [2, 3, 7, 8].map((n) => valida('2024', n)).join() === 'false,true,true,false')
  // Aceptado en la empresa dos: no puede ir a otra; y una empresa sin mentor no recibe alumnos
  await falla('aceptado en una empresa y asignado a otra', { id_empresa: emp4.id_empresa, id_iniciativa_empresa: null }, 409, /fue aceptado en Empresa dos/)
  const mentoresDos = [85, 87].map((id) => [id, personalDual.get(id)])
  mentoresDos.forEach(([id]) => personalDual.delete(id))
  await falla('empresa sin Mentor de UE activo', {}, 409, /no tiene un Mentor de UE/)
  mentoresDos.forEach(([id, m]) => personalDual.set(id, m))

  const formatosAntes = await db.all('SELECT clave FROM cat_formato')
  if (formatosAntes.length === 0) {
    r = await post('/enlace/asignaciones', enlace, base)
    check('sin catálogo de formatos → 500 con mensaje claro (y no se crea nada)', r.status === 500 && /catálogo de formatos/.test(r.json?.error ?? '') &&
      !(await db.one('SELECT 1 FROM asignacion WHERE id_alumno = $1', [idNuevo])), r.txt)
  }
  const clavesFormato = new Set(formatosAntes.map((f) => f.clave))
  for (const [clave, codigo, nombre] of [['K', 'FOR-GSE-SAC-01-K', 'Plan de Formación'], ['L', 'FOR-GSE-SAC-01-L', 'Plan de Rotación'], ['M', 'FOR-GSE-SAC-01-M', 'Puesto de Aprendizaje'], ['N', 'FOR-GSE-SAC-01-Ñ', 'Reporte de Actividades'], ['O', 'FOR-GSE-SAC-01-O', 'Seguimiento y Evaluación']]) {
    if (!clavesFormato.has(clave)) formatosInsertados.push((await db.one('INSERT INTO cat_formato (clave, codigo, nombre) VALUES ($1, $2, $3) RETURNING id_formatos', [clave, codigo, nombre])).id_formatos)
  }

  r = await post('/enlace/asignaciones', enlace, { ...base, id_personal_dual: 82 })
  check('POST /enlace/asignaciones 201 ACTIVA, con la duración en cuatrimestres', r.status === 201 && r.json?.estatus === 'ACTIVA' && r.json?.duracion_estancia_dual === '4 cuatrimestres', r.txt)
  check('el Mentor de UE lo pone el servicio: el primero activo de la empresa', r.json?.id_mentor_ue === 85, r.txt)
  const asigNuevo = r.json
  const rels = await db.all(`SELECT f.clave, r.parcial, r.estatus, r.estatus_evaluacion FROM rel_formato_asignacion r JOIN cat_formato f USING (id_formatos) WHERE r.id_asignacion = $1 ORDER BY f.clave, r.parcial`, [asigNuevo.id_asignacion])
  check('se generan K, L, M, O y Ñ ×3 parciales en BORRADOR / PENDIENTE', rels.map((x) => `${x.clave}${x.parcial}`).join() === 'K0,L0,M0,N1,N2,N3,O0' && rels.every((x) => x.estatus === 'BORRADOR' && x.estatus_evaluacion === 'PENDIENTE'), JSON.stringify(rels))
  check('se guardan las materias de la estancia', (await db.one('SELECT COUNT(*)::int AS n FROM rel_asignacion_asignatura WHERE id_asignacion = $1', [asigNuevo.id_asignacion])).n === 2)
  check('la solicitud a esa empresa sigue ACEPTADA', (await db.one('SELECT estatus FROM solicitud_interes WHERE id_solicitud = $1', [sol2.id_solicitud])).estatus === 'ACEPTADA')
  check('el cupo libre se recalcula con las activas (3 - 2 = 1)', (await db.one('SELECT cupo_actual FROM empresa WHERE id_empresa = $1', [emp2.id_empresa])).cupo_actual === 1)
  const bit1 = await db.all('SELECT evento, id_cat_user FROM bitacora_asignacion WHERE id_asignacion = $1', [asigNuevo.id_asignacion])
  check('bitácora: ASIGNACION_CREADA con quién la hizo', bit1.length === 1 && bit1[0].evento === 'ASIGNACION_CREADA' && bit1[0].id_cat_user === 1, JSON.stringify(bit1))
  r = await post('/enlace/asignaciones', enlace, base); check('el alumno ya tiene una asignación activa → 409', ...st(r, 409))

  r = await entrevista({ acepta: false, respuesta: 'Tarde' }); check('con asignación activa ya no cambia la entrevista (409)', ...st(r, 409))
  r = await put(`/asignaciones/${asigNuevo.id_asignacion}/proyecto`, nuevo, { nombre_proyecto: 'Otro' }); check('con iniciativa el alumno no cambia el proyecto (409)', ...st(r, 409))
  r = await put(`/asignaciones/${asigNuevo.id_asignacion}/proyecto`, deEnlace, { nombre_proyecto: 'Otro' }); check('otro alumno no cambia el proyecto (403)', ...st(r, 403))
  await db.query('UPDATE asignacion SET id_iniciativa_empresa = NULL WHERE id_asignacion = $1', [asigNuevo.id_asignacion])
  r = await put(`/asignaciones/${asigNuevo.id_asignacion}/proyecto`, nuevo, { nombre_proyecto: ' ' }); check('proyecto vacío → 400', ...st(r, 400))
  r = await put(`/asignaciones/${asigNuevo.id_asignacion}/proyecto`, nuevo, { nombre_proyecto: 'Mi proyecto' }); check('sin iniciativa el alumno captura el nombre del proyecto', ...st(r, 200))
  r = await get(`/asignaciones/${asigNuevo.id_asignacion}`, nuevo); check('el detalle muestra el proyecto y que es editable', r.json?.proyecto === 'Mi proyecto' && r.json?.proyecto_editable === true, r.txt.slice(0, 300))
  // Se regresa al estado con iniciativa que usan las pruebas siguientes
  await db.query('UPDATE asignacion SET id_iniciativa_empresa = $2, proyecto_alumno = NULL WHERE id_asignacion = $1', [asigNuevo.id_asignacion, ini2.id_iniciativa_empresa])
  await db.query(`DELETE FROM bitacora_asignacion WHERE id_asignacion = $1 AND evento = 'PROYECTO_ACTUALIZADO'`, [asigNuevo.id_asignacion])

  await db.query(`INSERT INTO solicitud_interes (id_alumno, id_empresa, estatus) VALUES ($1, $2, 'ACEPTADA')`, [idOtro, emp4.id_empresa])
  r = await get('/alumno/dashboard', nuevo); check('panel: ya asignado, no está en espera', r.json?.asignacion?.id_asignacion === asigNuevo.id_asignacion && r.json?.aceptado_sin_asignar === false, r.txt.slice(0, 200))
  const baseOtro = { ...base, id_alumno: idOtro, id_empresa: emp4.id_empresa, id_iniciativa_empresa: ini4.id_iniciativa_empresa }
  const dobles = await Promise.all([post('/enlace/asignaciones', enlace, baseOtro), post('/enlace/asignaciones', enlace, baseOtro)])
  check('2 altas simultáneas del mismo alumno: solo una se crea', dobles.filter((x) => x.status === 201).length === 1 && dobles.filter((x) => x.status === 409).length === 1, `(${dobles.map((x) => x.status).join(',')})`)
  const asigOtro = dobles.find((x) => x.status === 201)?.json
  check('empresa cuatro sin cupo libre tras la asignación', (await db.one('SELECT cupo_actual FROM empresa WHERE id_empresa = $1', [emp4.id_empresa])).cupo_actual === 0)

  r = await get('/enlace/asignaciones?estatus=XYZ', enlace); check('filtro de estatus inválido → 400', ...st(r, 400))
  r = await get('/enlace/asignaciones?estatus=ACTIVA', enlace)
  const vistaA = r.json?.find((x) => x.id_asignacion === asigNuevo.id_asignacion)
  check('GET /enlace/asignaciones con nombres del alumno y de los dos mentores (personal)', r.status === 200 && vistaA?.alumno?.nombre_completo === 'Alumno Nuevo Prueba' &&
    vistaA?.mentor_ue?.nombre_completo === 'Mentor UE Empresa Dos' && vistaA?.mentor_academico?.nombre_completo === 'Mentora Académica Uno' && vistaA?.parciales_pendientes === 3, JSON.stringify(vistaA)?.slice(0, 300))
  r = await get('/enlace/asignaciones', mentorUe); check('mentor UE → 403', ...st(r, 403))

  r = await put(`/enlace/asignaciones/${asigNuevo.id_asignacion}/mentores`, enlace, {}); check('PUT mentores sin datos → 400', ...st(r, 400))
  r = await put(`/enlace/asignaciones/${asigNuevo.id_asignacion}/mentores`, enlace, { id_mentor_ue: 86 }); check('PUT Mentor de UE de otra empresa → 400', ...st(r, 400))
  r = await put(`/enlace/asignaciones/${asigNuevo.id_asignacion}/mentores`, enlace, { id_mentor_ue: 87 }); check('PUT otro Mentor de UE de la misma empresa → 400', r.status === 400 && /no se puede elegir/.test(r.json?.error ?? ''), r.txt)
  r = await put('/enlace/asignaciones/999999/mentores', enlace, { id_personal_dual: 83 }); check('PUT mentores de asignación inexistente → 404', ...st(r, 404))
  r = await put(`/enlace/asignaciones/${asigNuevo.id_asignacion}/mentores`, enlace, { id_personal_dual: 83 })
  check('PUT mentores 200 cambia el Mentor Académico', r.status === 200 && r.json?.id_personal_dual === 83, r.txt)
  await put(`/enlace/asignaciones/${asigNuevo.id_asignacion}/mentores`, enlace, { id_personal_dual: 83 })
  r = await get(`/enlace/asignaciones/${asigNuevo.id_asignacion}/bitacora`, enlace)
  check('bitácora: el cambio de mentor se registra una vez (repetirlo no duplica)', r.status === 200 && r.json?.map((x) => x.evento).join() === 'ASIGNACION_CREADA,MENTOR_ACADEMICO_ASIGNADO' && /82 → 83/.test(r.json?.[1]?.descripcion ?? ''), r.txt.slice(0, 300))

  r = await put(`/enlace/asignaciones/${asigOtro.id_asignacion}/estatus`, enlace, { estatus: 'PAUSADA' }); check('PUT estatus inválido → 400', ...st(r, 400))
  r = await put(`/enlace/asignaciones/${asigOtro.id_asignacion}/estatus`, enlace, { estatus: 'FINALIZADA' })
  check('FINALIZADA libera el cupo', r.status === 200 && r.json?.estatus === 'FINALIZADA' && (await db.one('SELECT cupo_actual FROM empresa WHERE id_empresa = $1', [emp4.id_empresa])).cupo_actual === 1, r.txt)
  r = await post('/enlace/asignaciones', enlace, { ...baseOtro, id_iniciativa_empresa: null }); check('otra asignación vigente en el mismo cuatrimestre → 409', ...st(r, 409))
  const mat8 = (await db.one(`INSERT INTO asignatura (nombre, clave, ubicacion, id_cat_programa_educativo) VALUES ('Materia de octavo', 'PR-08', '8', $1) RETURNING id_asignatura`, [idPrograma])).id_asignatura
  r = await post('/enlace/asignaciones', enlace, { ...baseOtro, id_iniciativa_empresa: null, cuatrimestre: 8, ids_asignaturas: [mat8] })
  check('nueva asignación en otro cuatrimestre 201', ...st(r, 201))
  r = await put(`/enlace/asignaciones/${asigOtro.id_asignacion}/estatus`, enlace, { estatus: 'ACTIVA' }); check('reactivar con otra activa del alumno → 409', ...st(r, 409))
  r = await put(`/enlace/asignaciones/${asigOtro.id_asignacion}/estatus`, enlace, { estatus: 'FINALIZADA' }); check('mismo estatus: 200 sin cambios', r.status === 200 && r.json?.estatus === 'FINALIZADA')
  r = await get(`/enlace/asignaciones/${asigOtro.id_asignacion}/bitacora`, enlace)
  check('bitácora del cambio de estatus (una entrada por cambio real)', r.json?.map((x) => x.descripcion).filter((d) => /Estatus/.test(d)).join('|') === 'Estatus: ACTIVA → FINALIZADA', r.txt.slice(0, 300))

  r = await get('/alumno/dashboard', nuevo)
  check('panel del alumno: asignación con 7 formatos, 2 materias y 3 evaluaciones pendientes', r.status === 200 && r.json?.asignacion?.id_asignacion === asigNuevo.id_asignacion &&
    r.json?.formatos?.length === 7 && r.json?.materias === 2 && r.json?.evaluaciones_pendientes === 3, r.txt.slice(0, 300))

  console.log('— competencias')
  const mat3 = (await post('/enlace/asignaturas', enlace, { nombre: 'Materia tres', clave: 'PR-03', ubicacion: '7', ambito_evaluacion: 'UE', id_cat_programa_educativo: idPrograma })).json
  const comp = (body) => post('/enlace/competencias', enlace, { id_cat_programa_educativo: idPrograma, descripcion_competencia: 'Competencia de prueba', ...body })
  r = await get('/enlace/competencias', mentorUe); check('mentor UE no administra competencias (403)', ...st(r, 403))
  r = await comp({ ids_asignaturas: [] }); check('sin asignaturas → 400', ...st(r, 400))
  r = await comp({ descripcion_competencia: ' ', ids_asignaturas: [mat1.id_asignatura] }); check('sin descripción → 400', ...st(r, 400))
  r = await comp({ ids_asignaturas: [mat1.id_asignatura, matAjena] }); check('asignatura de otro programa → 400', ...st(r, 400))
  r = await comp({ id_cat_programa_educativo: progNuevo.id_cat_programa_educativo, ids_asignaturas: [mat1.id_asignatura] }); check('programa inactivo → 400', ...st(r, 400))
  r = await comp({ ids_asignaturas: [mat1.id_asignatura, mat2.id_asignatura, mat3.id_asignatura] })
  check('POST 201 con 3 asignaturas (el Anexo C tiene competencias con muchas) y número 1', r.status === 201 && r.json?.no_competencia === '1', r.txt)
  const c1 = r.json
  r = await comp({ no_competencia: 9, ids_asignaturas: [mat2.id_asignatura] }); check('número explícito se guarda como texto', r.json?.no_competencia === '9', r.txt)
  const c9 = r.json
  r = await comp({ ids_asignaturas: [mat2.id_asignatura] }); check('el siguiente número después de "9" es "10" (no_competencia es texto)', r.json?.no_competencia === '10', r.txt)
  const simult = await Promise.all([1, 2, 3].map(() => comp({ ids_asignaturas: [mat3.id_asignatura] })))
  const nums = simult.map((x) => x.json?.no_competencia).sort()
  check('3 altas simultáneas toman números distintos (11, 12, 13)', simult.every((x) => x.status === 201) && nums.join() === '11,12,13', nums.join())
  r = await get(`/enlace/competencias?programa=${idPrograma}`, enlace)
  check('GET ordena por número (1, 9, 10, 11…) con asignaturas (y su ámbito IE/UE) y actividades_registradas', r.status === 200 &&
    r.json?.slice(0, 3).map((c) => c.no_competencia).join() === '1,9,10' && r.json[0].asignaturas.length === 3 && r.json[0].asignaturas.map((a) => a.ambito_evaluacion).join() === 'UE,IE,UE' && r.json[0].actividades_registradas === 0, r.txt.slice(0, 300))
  r = await get('/enlace/competencias?programa=abc', enlace); check('programa inválido en el filtro → 400', ...st(r, 400))

  await db.query(`INSERT INTO actividades (descripcion_actividad, id_cat_competencia, id_asignacion, parcial, id_asignatura) VALUES ('Actividad de prueba', $1, $2, 1, $3)`,
    [c1.id_cat_competencia, asigNuevo.id_asignacion, mat1.id_asignatura])
  r = await get(`/enlace/competencias?programa=${idPrograma}`, enlace)
  check('actividades_registradas cuenta las actividades de alumnos', r.json?.find((c) => c.id_cat_competencia === c1.id_cat_competencia)?.actividades_registradas === 1)
  r = await put(`/enlace/competencias/${c1.id_cat_competencia}`, enlace, { descripcion_competencia: 'X', ids_asignaturas: [mat2.id_asignatura] })
  check('quitar una asignatura con actividades de alumnos → 409 (§9.4)', ...st(r, 409))
  r = await put(`/enlace/competencias/${c1.id_cat_competencia}`, enlace, { descripcion_competencia: 'Competencia editada', ids_asignaturas: [mat1.id_asignatura, mat2.id_asignatura] })
  check('PUT 200: se puede quitar una asignatura sin actividades y conservar el número', r.status === 200 && r.json?.descripcion_competencia === 'Competencia editada' && r.json?.no_competencia === '1', r.txt)
  r = await put(`/enlace/competencias/${c1.id_cat_competencia}`, enlace, { id_cat_programa_educativo: idProgramaInactivo, descripcion_competencia: 'Y', ids_asignaturas: [mat1.id_asignatura, matAjena] })
  check('PUT valida contra el programa guardado, no el que manda el cliente (400)', ...st(r, 400))
  r = await put('/enlace/competencias/999999', enlace, { descripcion_competencia: 'Y', ids_asignaturas: [mat1.id_asignatura] }); check('PUT competencia inexistente → 404', ...st(r, 404))
  r = await del(`/enlace/competencias/${c1.id_cat_competencia}`, enlace); check('borrar competencia con actividades → 409', ...st(r, 409))
  r = await del(`/enlace/competencias/${c9.id_cat_competencia}`, enlace); check('borrar competencia sin uso 200 (también sus asignaturas)', r.status === 200 &&
    !(await db.one('SELECT 1 FROM rel_competencia_asignatura WHERE id_cat_competencia = $1', [c9.id_cat_competencia])), r.txt)
  r = await del(`/enlace/competencias/${c9.id_cat_competencia}`, enlace); check('borrarla otra vez → 404', ...st(r, 404))

  console.log('— planeación')
  const tema = (body) => post('/enlace/planeacion', enlace, { id_asignatura: mat1.id_asignatura, parcial: 1, titulo: 'Tema', ...body })
  r = await tema({ parcial: 4 }); check('parcial 4 → 400', ...st(r, 400))
  r = await tema({ titulo: '' }); check('sin título → 400', ...st(r, 400))
  r = await tema({ id_asignatura: 999999 }); check('asignatura inexistente → 404', ...st(r, 404))
  const t1 = (await tema({ titulo: 'Introducción', resultado_esperado: 'Conoce el tema' })).json
  const t2 = (await tema({ titulo: 'Práctica' })).json
  const t3 = (await tema({ parcial: 2, titulo: 'Parcial dos' })).json
  check('el orden se asigna por parcial (1, 2 y 1)', t1?.orden === 1 && t2?.orden === 2 && t3?.orden === 1, JSON.stringify([t1?.orden, t2?.orden, t3?.orden]))
  const temasSim = await Promise.all([1, 2, 3, 4].map((i) => tema({ parcial: 3, titulo: `Simultáneo ${i}` })))
  check('4 altas simultáneas en un parcial no repiten orden', temasSim.map((x) => x.json?.orden).sort().join() === '1,2,3,4', temasSim.map((x) => x.status + ':' + x.json?.orden).join())
  r = await put(`/enlace/planeacion/${t2.id_planeacion_tema}`, enlace, { titulo: 'Práctica guiada', descripcion: 'Con ejercicios' })
  check('PUT tema 200 (no cambia parcial ni orden)', r.status === 200 && r.json?.titulo === 'Práctica guiada' && r.json?.orden === 2 && r.json?.parcial === 1, r.txt)
  r = await put('/enlace/planeacion/999999', enlace, { titulo: 'X' }); check('PUT tema inexistente → 404', ...st(r, 404))
  r = await get(`/enlace/planeacion?asignatura=${mat1.id_asignatura}`, enlace)
  check('GET ?asignatura= ordenado por parcial y orden', r.status === 200 && r.json?.map((x) => `${x.parcial}.${x.orden}`).join() === '1.1,1.2,2.1,3.1,3.2,3.3,3.4', r.txt.slice(0, 200))
  r = await del(`/enlace/planeacion/${t1.id_planeacion_tema}`, enlace); check('DELETE tema 200', ...st(r, 200))
  r = await del(`/enlace/planeacion/${t1.id_planeacion_tema}`, enlace); check('borrarlo otra vez → 404', ...st(r, 404))
  r = await get('/enlace/planeacion', mentorUe); check('mentor UE no administra la planeación (403)', ...st(r, 403))

  console.log('— expediente: relación con la asignación')
  const mentorToken = (sub, rol, idPd) => {
    cuentas.set(sub, activa(rol, PERMISOS[rol]))
    return firmar({ id_persona: sub, rol, permisos: [], id_personal_dual: idPd, id_empresa: null }, { subject: String(sub) })
  }
  const mUe85 = mentorToken(501, 'MENTOR_UE', 85)
  const mAca83 = mentorToken(502, 'MENTOR_ACADEMICO', 83)
  const mAca82 = mentorToken(503, 'MENTOR_ACADEMICO', 82)
  const mSinPd = mentorToken(504, 'MENTOR_UE', null)
  const otro = alumno(OTRO)

  r = await get('/mis-asignaciones', nuevo)
  check('alumno: /mis-asignaciones solo trae las suyas', r.status === 200 && r.json?.length === 1 && r.json[0].id_asignacion === asigNuevo.id_asignacion, r.txt.slice(0, 200))
  r = await get('/mis-asignaciones', mUe85); check('Mentor de UE: ve las que tiene a cargo', r.status === 200 && r.json?.some((a) => a.id_asignacion === asigNuevo.id_asignacion) && r.json.every((a) => a.id_mentor_ue === 85))
  r = await get('/mis-asignaciones', mSinPd); check('mentor sin id_personal_dual: lista vacía (no todas)', r.status === 200 && r.json?.length === 0, r.txt.slice(0, 100))
  r = await get(`/asignaciones/${asigNuevo.id_asignacion}`, deEnlace); check('otro alumno → 403', ...st(r, 403))
  r = await get(`/asignaciones/${asigNuevo.id_asignacion}`, mAca82); check('mentor académico que ya no la tiene → 403', ...st(r, 403))
  r = await get(`/asignaciones/${asigNuevo.id_asignacion}`, mAca83); check('mentor académico a cargo → 200', ...st(r, 200))
  r = await get(`/asignaciones/${asigNuevo.id_asignacion}`, mUe85); check('Mentor de UE a cargo → 200', ...st(r, 200))
  r = await get('/asignaciones/999999', enlace); check('asignación inexistente → 404', ...st(r, 404))

  await db.query(`UPDATE actividades SET desempeno = 'E' WHERE id_asignacion = $1`, [asigNuevo.id_asignacion])
  r = await get(`/asignaciones/${asigNuevo.id_asignacion}`, nuevo)
  const det = r.json
  check('detalle: materias, 7 formatos, escala 2024 con valores numéricos', det?.asignaturas?.length === 2 && det?.formatos?.length === 7 &&
    det?.escala?.length === 5 && det.escala.every((e) => typeof e.valor === 'number') && det.escala.at(-1).codigo === 'NA', JSON.stringify(det?.escala)?.slice(0, 200))
  check('detalle: competencias solo con las materias de la estancia', det?.competencias?.find((c) => c.id_cat_competencia === c1.id_cat_competencia)?.asignaturas?.map((a) => a.clave).join() === 'PR-01,PR-02', JSON.stringify(det?.competencias)?.slice(0, 300))
  check('detalle: planeación de sus materias', det?.planeacion?.length > 0 && det.planeacion.every((t) => [mat1.id_asignatura, mat2.id_asignatura].includes(t.id_asignatura)))
  const califP1 = det?.calificaciones?.[1]?.find((c) => c.id_asignatura === mat1.id_asignatura)
  check('calificaciones: promedio numérico con la escala numeric(5,2) (E → 10)', califP1?.actividades === 1 && califP1?.calificadas === 1 && califP1?.promedio === 10, JSON.stringify(califP1))
  check('detalle trae nombres de personal y el estatus', det?.alumno?.nombre_completo === 'Alumno Nuevo Prueba' && det?._estatus === 'ACTIVA')

  console.log('— formatos')
  const relDe = async (idAsig, clave, parcial = 0) => (await db.one(
    `SELECT r.id_rel FROM rel_formato_asignacion r JOIN cat_formato f USING (id_formatos) WHERE r.id_asignacion = $1 AND f.clave = $2 AND r.parcial = $3`, [idAsig, clave, parcial])).id_rel
  const relK = await relDe(asigNuevo.id_asignacion, 'K')
  const relO = await relDe(asigNuevo.id_asignacion, 'O')
  const relN1 = await relDe(asigNuevo.id_asignacion, 'N', 1)
  const relN2 = await relDe(asigNuevo.id_asignacion, 'N', 2)
  const relN3 = await relDe(asigNuevo.id_asignacion, 'N', 3)
  r = await get(`/formatos/${relK}`, nuevo); check('GET /formatos/:id del alumno 200 con contenido {}', r.status === 200 && r.json?.clave === 'K' && JSON.stringify(r.json?.contenido) === '{}', r.txt.slice(0, 200))
  r = await get(`/formatos/${relK}`, deEnlace); check('formato de otro alumno → 403', ...st(r, 403))
  r = await get('/formatos/999999', nuevo); check('formato inexistente → 404', ...st(r, 404))
  r = await get(`/formatos/${relN1}/imprimible`, mUe85)
  const imp = r.json
  check('imprimible: formato, asignación, programa, empresa, iniciativa y competencias', r.status === 200 && imp?.formato?.clave === 'N' && imp?.formato?.parcial === 1 &&
    imp?.asignacion?.alumno?.nombre_completo === 'Alumno Nuevo Prueba' && imp?.programa?.nombre_carrera === 'Programa de prueba' && imp?.empresa?.razon_social === 'Empresa dos (prueba)' &&
    imp?.iniciativa?.nombre_proyecto === 'Iniciativa libre' && imp?.competencias?.length >= 1, r.txt.slice(0, 300))
  check('imprimible: actividades con su valor numérico y calificaciones', imp?.actividades?.[0]?.valor === 10 && imp?.calificaciones?.[1]?.length === 2)

  r = await put(`/formatos/${relK}`, nuevo, { contenido: [1, 2] }); check('contenido que es lista → 400', ...st(r, 400))
  r = await put(`/formatos/${relK}`, nuevo, { contenido: 'texto' }); check('contenido que no es objeto → 400', ...st(r, 400))
  r = await put(`/formatos/${relK}`, nuevo, { contenido: { grande: 'x'.repeat(70 * 1024) } }); check('contenido de más de 64 KB → 400', ...st(r, 400))
  r = await put(`/formatos/${relK}`, enlace, { contenido: {} }); check('el Enlace no edita formatos del alumno (403)', ...st(r, 403))
  r = await put(`/formatos/${relK}`, deEnlace, { contenido: {} }); check('otro alumno no edita el formato (403)', ...st(r, 403))
  r = await put(`/formatos/${relK}`, nuevo, { contenido: { descripcion_proyecto: 'Sistema de inventarios', objetivos: ['a', 'b'] } })
  check('PUT /formatos/:id 200 guarda el contenido como JSON', r.status === 200 && r.json?.contenido?.descripcion_proyecto === 'Sistema de inventarios' && r.json?.contenido?.objetivos?.length === 2, r.txt.slice(0, 200))

  r = await put(`/formatos/${relO}`, nuevo, { contenido: { comentarios: 'mío', calificaciones: [{ x: 1 }] } })
  check('formato O: el alumno no puede escribir calificaciones', r.status === 200 && r.json?.contenido?.comentarios === 'mío' && !('calificaciones' in (r.json?.contenido ?? {})), r.txt.slice(0, 200))
  await db.query(`UPDATE rel_formato_asignacion SET contenido = contenido || '{"calificaciones": [{"id_asignatura": 1, "codigo": "E"}], "retroalimentacion_final": "Buen cierre"}'::jsonb WHERE id_rel = $1`, [relO])
  r = await put(`/formatos/${relO}`, nuevo, { contenido: { comentarios: 'cambio', calificaciones: [], retroalimentacion_final: 'hackeado' } })
  check('formato O: se conservan calificaciones y retroalimentación final del Mentor', r.status === 200 && r.json?.contenido?.comentarios === 'cambio' &&
    r.json?.contenido?.calificaciones?.[0]?.codigo === 'E' && r.json?.contenido?.retroalimentacion_final === 'Buen cierre', r.txt.slice(0, 300))

  r = await post(`/formatos/${relN2}/enviar`, nuevo); check('enviar Ñ sin actividades en ese parcial → 422', ...st(r, 422))
  r = await post(`/formatos/${relN1}/enviar`, nuevo); check('enviar Ñ con actividades 200', r.status === 200 && r.json?.estatus === 'EN_REVISION', r.txt)
  r = await post(`/formatos/${relK}/enviar`, enlace); check('el Enlace no envía formatos (403)', ...st(r, 403))
  r = await post(`/formatos/${relK}/enviar`, nuevo); check('enviar K 200: EN_REVISION con fecha de envío', r.status === 200 && r.json?.estatus === 'EN_REVISION' && r.json?.fecha_envio, r.txt)
  r = await post(`/formatos/${relK}/enviar`, nuevo); check('enviarlo otra vez → 409', ...st(r, 409))
  r = await put(`/formatos/${relK}`, nuevo, { contenido: {} }); check('editar mientras está en revisión → 409', ...st(r, 409))

  r = await get('/revision', enlace)
  const enCola = r.json?.find((x) => x.id_rel === relK)
  check('GET /revision (por omisión EN_REVISION) con la asignación y el nombre del alumno', r.status === 200 && enCola?.asignacion?.alumno?.nombre_completo === 'Alumno Nuevo Prueba' && r.json.every((x) => x.estatus === 'EN_REVISION'), r.txt.slice(0, 200))
  r = await get('/revision?estatus=XYZ', enlace); check('estatus de la cola inválido → 400', ...st(r, 400))
  r = await get('/revision', mUe85); check('mentor no ve la cola de revisión (403)', ...st(r, 403))

  r = await put(`/formatos/${relK}/revisar`, nuevo, { decision: 'ACEPTADO' }); check('el alumno no revisa (403)', ...st(r, 403))
  r = await put(`/formatos/${relK}/revisar`, enlace, { decision: 'TAL_VEZ' }); check('decisión inválida → 400', ...st(r, 400))
  r = await put(`/formatos/${relK}/revisar`, enlace, { decision: 'RECHAZADO', observaciones: '  ' }); check('rechazar sin observaciones → 400', ...st(r, 400))
  r = await put(`/formatos/${relK}/revisar`, enlace, { decision: 'RECHAZADO', observaciones: 'Falta el objetivo general' })
  check('rechazar con observaciones 200', r.status === 200 && r.json?.estatus === 'RECHAZADO' && r.json?.observaciones === 'Falta el objetivo general' && r.json?.fecha_revision, r.txt)
  r = await put(`/formatos/${relK}/revisar`, enlace, { decision: 'ACEPTADO' }); check('revisar uno que ya no está en revisión → 409', ...st(r, 409))
  r = await put(`/formatos/${relK}`, nuevo, { contenido: { descripcion_proyecto: 'Sistema de inventarios', objetivo_general: 'Controlar existencias' } }); check('rechazado: el alumno puede corregirlo', ...st(r, 200))
  r = await post(`/formatos/${relK}/enviar`, nuevo); check('al reenviarlo se limpian las observaciones', r.status === 200 && r.json?.observaciones === null, r.txt)
  const dobleRev = await Promise.all([put(`/formatos/${relK}/revisar`, enlace, { decision: 'ACEPTADO' }), put(`/formatos/${relK}/revisar`, enlace, { decision: 'RECHAZADO', observaciones: 'X' })])
  check('2 revisiones simultáneas: solo una se aplica', dobleRev.filter((x) => x.status === 200).length === 1 && dobleRev.filter((x) => x.status === 409).length === 1, `(${dobleRev.map((x) => x.status).join(',')})`)
  r = await get(`/enlace/asignaciones/${asigNuevo.id_asignacion}/bitacora`, enlace)
  const eventos = r.json?.map((x) => x.evento) ?? []
  check('bitácora: envíos y revisiones de formatos', eventos.filter((e) => e === 'FORMATO_ENVIADO').length === 3 && eventos.includes('FORMATO_RECHAZADO') && eventos.filter((e) => /^FORMATO_(ACEPTADO|RECHAZADO)$/.test(e)).length === 2, eventos.join())

  const relKOtro = await relDe(asigOtro.id_asignacion, 'K')
  r = await put(`/formatos/${relKOtro}`, otro, { contenido: { a: 1 } }); check('formatos de una asignación FINALIZADA no se editan (409)', ...st(r, 409))
  r = await get(`/formatos/${relKOtro}`, otro); check('pero el alumno sí puede consultarlos', ...st(r, 200))

  console.log('— actividades del reporte Ñ')
  const act = (body, tok = nuevo) => post(`/asignaciones/${asigNuevo.id_asignacion}/actividades`, tok, { id_cat_competencia: c1.id_cat_competencia, descripcion_actividad: 'Actividad', ...body })
  r = await act({ parcial: 1, id_asignatura: mat1.id_asignatura }); check('parcial con el reporte ya enviado → 409', ...st(r, 409))
  r = await act({ parcial: 2, id_asignatura: mat3.id_asignatura }); check('asignatura que no es de la estancia → 400', ...st(r, 400))
  r = await act({ parcial: 4, id_asignatura: mat1.id_asignatura }); check('parcial 4 → 400', ...st(r, 400))
  r = await act({ parcial: 2, id_asignatura: mat1.id_asignatura, horas_dedicacion: -1 }); check('horas negativas → 400', ...st(r, 400))
  r = await act({ parcial: 2, id_asignatura: mat1.id_asignatura }, deEnlace); check('otro alumno no captura en esta asignación (403)', ...st(r, 403))
  r = await act({ parcial: 2, id_asignatura: mat1.id_asignatura }, mUe85); check('el mentor no captura actividades (403)', ...st(r, 403))
  r = await act({ parcial: 2, id_asignatura: mat1.id_asignatura, descripcion_actividad: 'Diseño de la base de datos', entregable: 'Diagrama ER', horas_dedicacion: '12.5' })
  check('POST actividad 201 (asignatura UE)', r.status === 201 && Number(r.json?.horas_dedicacion) === 12.5 && r.json?.parcial === 2, r.txt)
  const actUe2 = r.json
  r = await act({ parcial: 2, id_asignatura: mat2.id_asignatura, descripcion_actividad: 'Reporte técnico' }); check('POST actividad 201 (asignatura IE)', ...st(r, 201))
  const actIe2 = r.json
  r = await put(`/actividades/${actIe2.id_actividades}`, nuevo, { id_cat_competencia: c1.id_cat_competencia, id_asignatura: mat2.id_asignatura, descripcion_actividad: 'Reporte técnico v2' })
  check('PUT actividad 200', r.status === 200 && r.json?.descripcion_actividad === 'Reporte técnico v2' && r.json?.parcial === 2, r.txt)
  const actP1 = (await db.one('SELECT id_actividades FROM actividades WHERE id_asignacion = $1 AND parcial = 1', [asigNuevo.id_asignacion])).id_actividades
  r = await put(`/actividades/${actP1}`, nuevo, { id_cat_competencia: c1.id_cat_competencia, id_asignatura: mat1.id_asignatura, descripcion_actividad: 'X' }); check('editar actividad de un reporte enviado → 409', ...st(r, 409))
  const temporal = (await act({ parcial: 2, id_asignatura: mat1.id_asignatura, descripcion_actividad: 'Para borrar' })).json
  await put(`/actividades/${temporal.id_actividades}`, nuevo, { id_cat_competencia: c1.id_cat_competencia, id_asignatura: mat1.id_asignatura, descripcion_actividad: 'Para borrar v2' })
  r = await del(`/actividades/${temporal.id_actividades}`, nuevo)
  const bitTemporal = await db.all(`SELECT evento, id_actividades FROM bitacora_actividades WHERE descripcion LIKE 'Parcial 2%' OR descripcion LIKE $1`, [`Actividad ${temporal.id_actividades} %`])
  check('DELETE actividad con bitácora previa 200 (el boceto fallaba por la FK); el historial se conserva', r.status === 200 &&
    bitTemporal.some((b) => b.evento === 'ACTIVIDAD_ELIMINADA') && !(await db.one('SELECT 1 FROM bitacora_actividades WHERE id_actividades = $1', [temporal.id_actividades])), r.txt)
  r = await del(`/actividades/${temporal.id_actividades}`, nuevo); check('borrarla otra vez → 404', ...st(r, 404))
  r = await get(`/asignaciones/${asigNuevo.id_asignacion}/actividades?parcial=2`, mUe85)
  check('GET actividades del parcial con el ámbito de su asignatura', r.status === 200 && r.json?.length === 2 && r.json.map((x) => x.ambito_evaluacion).sort().join() === 'IE,UE', r.txt.slice(0, 200))

  console.log('— puestos del formato M')
  const relM = await relDe(asigNuevo.id_asignacion, 'M')
  r = await post(`/asignaciones/${asigNuevo.id_asignacion}/puestos`, nuevo, { objetivo: 'x' }); check('puesto sin nombre → 400', ...st(r, 400))
  r = await post(`/asignaciones/${asigNuevo.id_asignacion}/puestos`, deEnlace, { nombre: 'X' }); check('otro alumno → 403', ...st(r, 403))
  r = await post(`/asignaciones/${asigNuevo.id_asignacion}/puestos`, nuevo, { nombre: 'Desarrollador junior', periodo: 'Sep-Dic', objetivo: 'Apoyar al equipo' })
  check('POST puesto 201 (cuatrimestre por omisión el de la asignación)', r.status === 201 && r.json?.cuatrimestre === 7, r.txt)
  const puesto = r.json
  r = await put(`/puestos/${puesto.id_puesto}`, nuevo, { nombre: 'Desarrollador junior', cuatrimestre: 8 }); check('PUT puesto 200', r.status === 200 && r.json?.cuatrimestre === 8, r.txt)
  r = await post(`/formatos/${relM}/enviar`, nuevo); check('enviar el formato M 200', ...st(r, 200))
  r = await put(`/puestos/${puesto.id_puesto}`, nuevo, { nombre: 'Otro' }); check('con el M enviado no se editan puestos (409, nuevo)', ...st(r, 409))
  r = await del(`/puestos/${puesto.id_puesto}`, nuevo); check('ni se borran (409)', ...st(r, 409))

  console.log('— evaluación del Mentor de UE')
  const mUe86 = mentorToken(505, 'MENTOR_UE', 86)
  r = await post(`/formatos/${relN2}/enviar`, nuevo); check('el alumno envía el Ñ del parcial 2', ...st(r, 200))
  r = await get(`/asignaciones/${asigNuevo.id_asignacion}/evaluacion/2`, mUe85)
  const ev2 = r.json
  const asigsEv = ev2?.competencias?.flatMap((c) => c.asignaturas) ?? []
  check('GET evaluación: marca qué asignaturas califica el Mentor de UE', r.status === 200 && asigsEv.find((a) => a.id_asignatura === mat1.id_asignatura)?.la_evalua_el_mentor_ue === true &&
    asigsEv.find((a) => a.id_asignatura === mat2.id_asignatura)?.la_evalua_el_mentor_ue === false && ev2?.todas_calificadas === false, r.txt.slice(0, 300))
  r = await get(`/asignaciones/${asigNuevo.id_asignacion}/evaluacion/5`, mUe85); check('parcial 5 → 400', ...st(r, 400))
  r = await put(`/actividades/${actIe2.id_actividades}/desempeno`, mUe85, { desempeno: 'A' })
  check('calificar una asignatura IE → 403 (la evalúa la Institución)', r.status === 403 && /Institución/.test(r.json?.error ?? ''), r.txt)
  r = await put(`/actividades/${actUe2.id_actividades}/desempeno`, mUe85, { desempeno: 'A' }); check('calificar el parcial 2 con el 1 abierto → 409', r.status === 409 && /parcial 1/.test(r.json?.error ?? ''), r.txt)
  r = await put(`/formatos/${relN2}/retroalimentacion`, mUe85, { retroalimentacion: 'x' }); check('ni retroalimentarlo → 409', r.status === 409 && /parcial 1/.test(r.json?.error ?? ''), r.txt)
  r = await post(`/formatos/${relN2}/cerrar-evaluacion`, mUe85); check('cerrar el parcial 2 con el 1 abierto → 409 (§9.3: en orden)', r.status === 409 && /parcial 1/.test(r.json?.error ?? ''), r.txt)
  r = await put(`/formatos/${relK}/retroalimentacion`, mUe85, { retroalimentacion: 'x' }); check('retroalimentación en un formato que no es Ñ → 400', ...st(r, 400))
  r = await post(`/formatos/${relN1}/cerrar-evaluacion`, mUe85); check('cerrar sin retroalimentación → 422', ...st(r, 422))
  r = await put(`/formatos/${relN1}/retroalimentacion`, mUe85, { retroalimentacion: 'Cumple lo esperado' }); check('retroalimentación del parcial 1 200', ...st(r, 200))
  r = await post(`/formatos/${relN1}/cerrar-evaluacion`, mUe85); check('cerrar el parcial 1 200: EVALUADO', r.status === 200 && r.json?.estatus_evaluacion === 'EVALUADO' && r.json?.fecha_evaluacion, r.txt)
  r = await put(`/actividades/${actP1}/desempeno`, mUe85, { desempeno: 'R' }); check('parcial cerrado: ya no se vuelve a calificar (409)', ...st(r, 409))
  r = await put(`/formatos/${relN1}/retroalimentacion`, mUe85, { retroalimentacion: 'cambio' }); check('ni se cambia su retroalimentación (409)', ...st(r, 409))
  r = await post(`/formatos/${relN1}/cerrar-evaluacion`, mUe85); check('cerrarlo otra vez → 409', ...st(r, 409))
  r = await put(`/formatos/${relN3}/retroalimentacion`, mUe85, { retroalimentacion: 'x' }); check('parcial 3 sin enviar → 409', r.status === 409 && /no envía/.test(r.json?.error ?? ''), r.txt)
  r = await put(`/actividades/${actUe2.id_actividades}/desempeno`, mUe85, { desempeno: 'AU' }); check('código de la escala 2020 en un programa 2024 → 400', ...st(r, 400))
  r = await put(`/actividades/${actUe2.id_actividades}/desempeno`, mAca83, { desempeno: 'A' }); check('el Mentor Académico no califica (403)', ...st(r, 403))
  r = await put(`/actividades/${actUe2.id_actividades}/desempeno`, mUe86, { desempeno: 'A' }); check('un Mentor de UE de otra asignación → 403', ...st(r, 403))
  r = await put(`/actividades/${actUe2.id_actividades}/desempeno`, mUe85, { desempeno: 'A' })
  check('calificar asignatura UE 200 y la evaluación del parcial pasa a EN_REVISION', r.status === 200 && r.json?.desempeno === 'A' &&
    (await db.one('SELECT estatus_evaluacion FROM rel_formato_asignacion WHERE id_rel = $1', [relN2])).estatus_evaluacion === 'EN_REVISION', r.txt)
  r = await get(`/asignaciones/${asigNuevo.id_asignacion}/evaluacion/2`, mUe85); check('todas_calificadas solo cuenta las UE', r.json?.todas_calificadas === true)

  r = await put(`/formatos/${relN2}/retroalimentacion`, mUe85, { retroalimentacion: 'Buen avance' }); check('retroalimentación del parcial 2 200', ...st(r, 200))
  r = await post(`/formatos/${relN2}/cerrar-evaluacion`, mUe85); check('cerrar el parcial 2 200 (la actividad IE sin calificar no lo impide)', r.status === 200 && r.json?.estatus_evaluacion === 'EVALUADO', r.txt)

  r = await get(`/asignaciones/${asigNuevo.id_asignacion}/cierre-o`, mUe85)
  check('cierre O antes del parcial 3: no se puede cerrar; solo asignaturas UE y aparte las IE', r.status === 200 && r.json?.puede_cerrar === false && r.json?.parciales_evaluados === 2 &&
    r.json?.asignaturas?.map((a) => a.id_asignatura).join() === String(mat1.id_asignatura) && r.json?.asignaturas_ie?.[0]?.id_asignatura === mat2.id_asignatura, r.txt.slice(0, 300))
  r = await put(`/asignaciones/${asigNuevo.id_asignacion}/cierre-o`, mUe85, { calificaciones: [{ id_asignatura: mat1.id_asignatura, codigo: 'A' }] }); check('cierre O con parciales pendientes → 409', ...st(r, 409))

  const actUe3 = (await act({ parcial: 3, id_asignatura: mat1.id_asignatura, descripcion_actividad: 'Pruebas e implantación' })).json
  await post(`/formatos/${relN3}/enviar`, nuevo)
  await put(`/actividades/${actUe3.id_actividades}/desempeno`, mUe85, { desempeno: 'B' })
  await put(`/formatos/${relN3}/retroalimentacion`, mUe85, { retroalimentacion: 'Cierre adecuado' })
  r = await post(`/formatos/${relN3}/cerrar-evaluacion`, mUe85); check('cerrar el parcial 3 200', ...st(r, 200))
  r = await get(`/asignaciones/${asigNuevo.id_asignacion}/cierre-o`, mUe85)
  const sug = r.json?.asignaturas?.[0]
  check('cierre O: promedio de los parciales (10, 9, 8 → 9) y nivel sugerido A', r.json?.puede_cerrar === true && sug?.promedio === 9 && sug?.codigo_sugerido === 'A' && sug?.parciales_con_calificacion === 3, r.txt.slice(0, 300))
  r = await put(`/asignaciones/${asigNuevo.id_asignacion}/cierre-o`, mUe85, { calificaciones: [] }); check('cierre O sin la calificación de una asignatura UE → 400', ...st(r, 400))
  r = await put(`/asignaciones/${asigNuevo.id_asignacion}/cierre-o`, mUe85, { calificaciones: [{ id_asignatura: mat1.id_asignatura, codigo: 'XX' }] }); check('código inválido → 400', ...st(r, 400))
  r = await put(`/asignaciones/${asigNuevo.id_asignacion}/cierre-o`, mAca83, { calificaciones: [{ id_asignatura: mat1.id_asignatura, codigo: 'A' }] }); check('el Mentor Académico no cierra (403)', ...st(r, 403))
  r = await put(`/asignaciones/${asigNuevo.id_asignacion}/cierre-o`, mUe85, { calificaciones: [{ id_asignatura: mat1.id_asignatura, codigo: 'A' }], retroalimentacion_final: 'Excelente estancia' })
  check('cierre O 200: calificación final con su valor numérico, EVALUADO', r.status === 200 && r.json?.estatus_evaluacion === 'EVALUADO' &&
    r.json?.contenido?.calificaciones?.[mat1.id_asignatura]?.valor === 9 && r.json?.contenido?.retroalimentacion_final === 'Excelente estancia', r.txt.slice(0, 300))
  r = await put(`/asignaciones/${asigNuevo.id_asignacion}/cierre-o`, mUe85, { calificaciones: [{ id_asignatura: mat1.id_asignatura, codigo: 'E' }] }); check('cierre O ya capturado → 409', ...st(r, 409))
  r = await put(`/formatos/${relO}`, nuevo, { contenido: { a: 1 } }); check('el alumno ya no edita el O evaluado (409)', ...st(r, 409))
  r = await get(`/enlace/asignaciones/${asigNuevo.id_asignacion}/bitacora`, enlace)
  const evs = r.json?.map((x) => x.evento) ?? []
  check('bitácora: 3 parciales cerrados y el cierre del cuatrimestre', evs.filter((e) => e === 'EVALUACION_CERRADA').length === 3 && evs.includes('CIERRE_CUATRIMESTRE'), evs.join())
  check('bitácora de actividades: altas, ediciones, calificaciones y bajas', (await db.one(
    `SELECT COUNT(DISTINCT evento)::int AS n FROM bitacora_actividades WHERE evento IN ('ACTIVIDAD_CREADA','ACTIVIDAD_EDITADA','ACTIVIDAD_CALIFICADA','ACTIVIDAD_ELIMINADA')`)).n === 4)

  await new Promise((res) => falso.close(res))
  cuentas.set(80, activa('ENLACE_DUAL', []))
  r = await get('/sesion', token(80)); check('personal caído y sin caché → 503 (no se acepta a ciegas)', ...st(r, 503))

  console.log(`\nRESULTADO: ${ok} ok, ${mal} fallos`)
} finally {
  academy.kill()
  falso.close()
  if (empresasCreadas.length) {
    const asigs = `SELECT id_asignacion FROM asignacion WHERE id_empresa = ANY($1)`
    await db.query(`DELETE FROM bitacora_actividades WHERE id_actividades IN (SELECT id_actividades FROM actividades WHERE id_asignacion IN (${asigs}))`, [empresasCreadas])
    for (const tabla of ['actividades', 'puesto', 'bitacora_asignacion', 'rel_formato_asignacion', 'rel_asignacion_asignatura']) {
      await db.query(`DELETE FROM ${tabla} WHERE id_asignacion IN (${asigs})`, [empresasCreadas])
    }
    await db.query('DELETE FROM asignacion WHERE id_empresa = ANY($1)', [empresasCreadas])
    await db.query('DELETE FROM bitacora_actividades WHERE id_actividades IS NULL AND id_cat_user = ANY($1)', [PERSONAS_PRUEBA])
    await db.query('DELETE FROM solicitud_interes WHERE id_empresa = ANY($1)', [empresasCreadas])
    await db.query('DELETE FROM iniciativa_empresa WHERE id_empresa = ANY($1)', [empresasCreadas])
    await db.query('DELETE FROM empresa WHERE id_empresa = ANY($1)', [empresasCreadas])
  }
  await db.query('DELETE FROM evaluacion_ingreso WHERE id_alumno IN (SELECT id_alumno FROM alumno WHERE id_persona = ANY($1))', [PERSONAS_PRUEBA])
  await db.query('DELETE FROM bitacora_cambio_programa WHERE id_alumno IN (SELECT id_alumno FROM alumno WHERE id_persona = ANY($1))', [PERSONAS_PRUEBA])
  await db.query('DELETE FROM alumno WHERE id_persona = ANY($1)', [PERSONAS_PRUEBA])
  const programas = [idPrograma, idProgramaInactivo, ...programasCreados].filter(Boolean)
  const asigsDe = 'SELECT id_asignatura FROM asignatura WHERE id_cat_programa_educativo = ANY($1)'
  await db.query(`DELETE FROM planeacion_tema WHERE id_asignatura IN (${asigsDe})`, [programas])
  await db.query(`DELETE FROM rel_competencia_asignatura WHERE id_asignatura IN (${asigsDe})`, [programas])
  await db.query('DELETE FROM cat_competencia WHERE id_cat_programa_educativo = ANY($1)', [programas])
  await db.query('DELETE FROM asignatura WHERE id_cat_programa_educativo = ANY($1)', [programas])
  await db.query('DELETE FROM cat_programa_educativo WHERE id_cat_programa_educativo = ANY($1)', [programas])
  if (formatosInsertados.length) await db.query('DELETE FROM cat_formato WHERE id_formatos = ANY($1)', [formatosInsertados])
  if (escalaInsertada.length) await db.query('DELETE FROM cat_escala WHERE id_cat_escala = ANY($1)', [escalaInsertada])
  await pool.end()
}
process.exit(mal ? 1 : 0)
