// Pruebas HTTP de api-svc-academy (esqueleto): sesión y resolución de id_alumno.
// Firma tokens de prueba con la llave PRIVADA de desarrollo de personal: nunca usar la de producción.
// Uso: PRUEBA_URL=http://localhost:4002/api PRUEBA_JWT_PRIVATE_KEY_PATH=keys/jwt-private.pem npm run probar:http
import fs from 'node:fs'
import crypto from 'node:crypto'
import jwt from 'jsonwebtoken'
import { db, pool } from '../src/configuraciones/baseDatos.js'

const BASE = process.env.PRUEBA_URL ?? 'http://localhost:4002/api'
const priv = fs.readFileSync(process.env.PRUEBA_JWT_PRIVATE_KEY_PATH)
const firmar = (claims, opts = {}, llave = priv) =>
  jwt.sign(claims, llave, { algorithm: 'RS256', issuer: 'api-svc-personal', audience: 'uttec-dual', expiresIn: '5m', ...opts })

let ok = 0, mal = 0
const check = (nombre, cond, extra = '') => {
  if (cond) { ok++; console.log(`  ✔ ${nombre}`) } else { mal++; console.log(`  ✘ ${nombre} ${extra}`) }
}
async function get(ruta, token, headers = {}) {
  const r = await fetch(BASE + ruta, { headers: { ...headers, ...(token ? { authorization: `Bearer ${token}` } : {}) } })
  const txt = await r.text()
  let json = null
  try { json = JSON.parse(txt) } catch {}
  return { status: r.status, json, txt, headers: r.headers }
}
const st = (r, s) => [r.status === s, `(status ${r.status} ${r.txt.slice(0, 160)})`]

// Datos de prueba: personas ficticias (ids altos) y un programa temporal
const PERSONA_CON_PERFIL = 900_001, PERSONA_SIN_PERFIL = 900_002, PERSONA_DUPLICADA = 900_003
let idPrograma
try {
  idPrograma = (await db.one(`INSERT INTO cat_programa_educativo (division, nombre_carrera, "version") VALUES ('PRUEBA','Programa de prueba','2024') RETURNING id_cat_programa_educativo`)).id_cat_programa_educativo
  const alta = (mat, persona) => db.one(`INSERT INTO alumno (matricula, id_cat_programa_educativo, id_persona) VALUES ($1,$2,$3) RETURNING id_alumno`, [mat, idPrograma, persona])
  const conPerfil = await alta('PRUEBA-0001', PERSONA_CON_PERFIL)
  await alta('PRUEBA-0002', PERSONA_DUPLICADA)
  await alta('PRUEBA-0003', PERSONA_DUPLICADA)

  const alumno = (id_persona) => firmar({ id_persona, rol: 'ALUMNO', permisos: ['formatos:ver_propios'], id_personal_dual: null, id_empresa: null }, { subject: String(id_persona) })
  const enlace = firmar({ id_persona: 1, rol: 'ENLACE_DUAL', permisos: ['catalogos:administrar'], id_personal_dual: 1, id_empresa: null }, { subject: '1' })
  const mentorUe = firmar({ id_persona: 2, rol: 'MENTOR_UE', permisos: ['evaluacion:calificar'], id_personal_dual: 2, id_empresa: 7 }, { subject: '2' })

  console.log('— básicos')
  let r = await fetch(BASE.replace(/\/api$/, '') + '/health'); check('GET /health 200', r.status === 200)
  r = await get(''); check('GET /api 200', ...st(r, 200))
  r = await get('/no-existe'); check('ruta inexistente 404', ...st(r, 404))
  r = await get('', null, { idTrackingReq: 'xyz-789' }); check('idTrackingReq entrante se reutiliza', r.headers.get('idtrackingreq') === 'xyz-789')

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
  check('enlace: rol, permisos e id_personal_dual del token', r.json?.rol === 'ENLACE_DUAL' && r.json?.permisos?.[0] === 'catalogos:administrar' && r.json?.id_personal_dual === 1 && r.json?.id_alumno === null && r.json?.tiene_perfil_alumno === null)
  r = await get('/sesion', mentorUe); check('mentor UE trae id_empresa', r.status === 200 && r.json?.id_empresa === 7)
  r = await get('/sesion', alumno(PERSONA_CON_PERFIL))
  check('alumno con perfil: id_alumno resuelto', r.status === 200 && r.json?.id_alumno === conPerfil.id_alumno && r.json?.tiene_perfil_alumno === true, r.txt)
  r = await get('/sesion', alumno(PERSONA_SIN_PERFIL))
  check('alumno sin perfil: id_alumno null', r.status === 200 && r.json?.id_alumno === null && r.json?.tiene_perfil_alumno === false, r.txt)
  r = await get('/sesion', alumno(PERSONA_DUPLICADA)); check('alumno con dos perfiles 409', ...st(r, 409))

  console.log(`\nRESULTADO: ${ok} ok, ${mal} fallos`)
} finally {
  await db.query('DELETE FROM alumno WHERE id_persona = ANY($1)', [[PERSONA_CON_PERFIL, PERSONA_SIN_PERFIL, PERSONA_DUPLICADA]])
  if (idPrograma) await db.query('DELETE FROM cat_programa_educativo WHERE id_cat_programa_educativo = $1', [idPrograma])
  await pool.end()
}
process.exit(mal ? 1 : 0)
