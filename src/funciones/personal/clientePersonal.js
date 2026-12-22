import { env } from '../../configuraciones/env.js'
import { HttpError } from '../utilerias/httpError.js'

// Cliente de /internal/* de api-svc-personal. Reemplaza los JOIN a persona/personal_dual del boceto.
// `idTrackingReq` (res.locals.idTrackingReq) se reenvía para seguir una petición entre servicios.

const MAX_IDS = 200 // tope de personal por llamada a /internal/personas/resolver

async function llamar(metodo, ruta, { body, idTrackingReq } = {}) {
  let res
  try {
    res = await fetch(env.API_URL_PERSONAL + ruta, {
      method: metodo,
      headers: {
        'x-internal-token': env.INTERNAL_TOKEN,
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(idTrackingReq ? { idTrackingReq } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(env.TIMEOUT_PERSONAL_MS),
    })
  } catch (e) {
    console.error(idTrackingReq ?? "-", `[clientePersonal] ${metodo} ${ruta}:`, e.name === 'TimeoutError' ? 'timeout' : e.message)
    throw new HttpError(503, 'El servicio de personal no está disponible, intenta de nuevo en unos momentos')
  }
  if (res.status === 404) return null
  if (!res.ok) {
    // 401 aquí casi siempre es INTERNAL_TOKEN distinto entre servicios: es error de configuración, no del usuario
    console.error(idTrackingReq ?? "-", `[clientePersonal] ${metodo} ${ruta} respondió ${res.status}`)
    throw new HttpError(502, 'Respuesta inesperada del servicio de personal')
  }
  return res.json()
}

const lotes = (ids) => {
  const salida = []
  for (let i = 0; i < ids.length; i += MAX_IDS) salida.push(ids.slice(i, i + MAX_IDS))
  return salida
}
const unicos = (ids) => [...new Set((ids ?? []).filter((v) => v != null))]

// Nombres y datos de contacto. Devuelve { personas: {id: persona}, personal_dual: {id: {..., persona}} }.
// Un id que personal no conoce simplemente no aparece en el resultado.
export async function resolver({ persona_ids, personal_dual_ids } = {}, idTrackingReq) {
  const personas = unicos(persona_ids)
  const personal = unicos(personal_dual_ids)
  const salida = { personas: {}, personal_dual: {} }
  const n = Math.max(lotes(personas).length, lotes(personal).length)
  for (let i = 0; i < n; i++) {
    const r = await llamar('POST', '/internal/personas/resolver', {
      body: { persona_ids: lotes(personas)[i] ?? [], personal_dual_ids: lotes(personal)[i] ?? [] },
      idTrackingReq,
    })
    Object.assign(salida.personas, r.personas)
    Object.assign(salida.personal_dual, r.personal_dual)
  }
  return salida
}

// { id_personal_dual, tipo, id_empresa, id_persona, activo } o null si no existe.
export const obtenerPersonalDual = (id, idTrackingReq) =>
  llamar('GET', `/internal/personal-dual/${encodeURIComponent(id)}`, { idTrackingReq })

// Mentores (MENTOR_UE / MENTOR_ACADEMICO), sin nombres. Filtros opcionales: tipo, id_empresa.
export function listarPersonalDual({ tipo, id_empresa } = {}, idTrackingReq) {
  const q = new URLSearchParams()
  if (tipo) q.set('tipo', tipo)
  if (id_empresa) q.set('id_empresa', String(id_empresa))
  return llamar('GET', `/internal/personal-dual${q.size ? `?${q}` : ''}`, { idTrackingReq })
}

// { id_cat_user, activo, rol, permisos } o null si la cuenta no existe. Se guarda CACHE_CUENTA_MS para no
// llamar a personal en cada petición; una desactivación tarda como máximo ese tiempo en surtir efecto.
const cacheCuentas = new Map()
const MAX_CACHE = 5000

export async function estadoCuenta(idCatUser, idTrackingReq) {
  const hit = cacheCuentas.get(idCatUser)
  if (hit && Date.now() - hit.t < env.CACHE_CUENTA_MS) return hit.v
  const v = await llamar('GET', `/internal/cuentas/${encodeURIComponent(idCatUser)}`, { idTrackingReq })
  if (cacheCuentas.size >= MAX_CACHE) cacheCuentas.clear()
  cacheCuentas.set(idCatUser, { t: Date.now(), v })
  return v
}
