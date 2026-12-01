import { verificarToken as verificarJwt } from '../funciones/seguridad/tokens.js'
import { HttpError } from '../funciones/utilerias/httpError.js'
import { asyncH } from '../funciones/utilerias/asynch.js'
import * as alumnoDao from '../dao/alumno.js'
import { estadoCuenta } from '../funciones/personal/clientePersonal.js'

// Verifica el JWT de api-svc-personal con su llave pública y pregunta a personal si la cuenta sigue
// activa (caché de CACHE_CUENTA_MS). El rol y los permisos que valen son los vigentes en personal,
// no los que trae el token, igual que en el verificaToken de personal.
export const verificaToken = asyncH(async (req, res, next) => {
  const token = /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1]
  if (!token) throw new HttpError(401, 'Sesión requerida')

  let p
  try {
    p = verificarJwt(token)
  } catch {
    throw new HttpError(401, 'Sesión inválida o expirada')
  }

  const idCatUser = Number(p.sub)
  if (!Number.isSafeInteger(idCatUser) || !Number.isSafeInteger(p.id_persona) || typeof p.rol !== 'string') {
    throw new HttpError(401, 'Sesión inválida o expirada')
  }

  // Si personal no responde se lanza 503 (no se acepta el token a ciegas)
  const cuenta = await estadoCuenta(idCatUser, res.locals.idTrackingReq)
  if (!cuenta || !cuenta.activo) throw new HttpError(401, 'Cuenta inactiva o inexistente')

  req.user = {
    id_cat_user: idCatUser,
    id_persona: p.id_persona,
    rol: cuenta.rol,
    permisos: Array.isArray(cuenta.permisos) ? cuenta.permisos : [],
    id_personal_dual: p.id_personal_dual ?? null,
    id_empresa: p.id_empresa ?? null, // empresa del Mentor de UE
    id_alumno: null,
  }

  // El perfil académico del alumno vive aquí; puede no existir todavía (recién registrado).
  if (req.user.rol === 'ALUMNO') {
    const filas = await alumnoDao.buscarPorPersona(p.id_persona)
    if (filas.length > 1) {
      console.error(res.locals.idTrackingReq, `id_persona ${p.id_persona} tiene más de un alumno`)
      throw new HttpError(409, 'Tu cuenta tiene más de un perfil de alumno; contacta al Enlace dual')
    }
    req.user.id_alumno = filas[0]?.id_alumno ?? null
  }
  next()
})

// Para rutas del alumno que necesitan su perfil académico ya creado.
export const requierePerfilAlumno = (req, _res, next) => {
  if (req.user.rol !== 'ALUMNO') throw new HttpError(403, 'Tu rol no puede realizar esta acción')
  if (!req.user.id_alumno) throw new HttpError(409, 'Completa tu perfil académico para continuar')
  next()
}
