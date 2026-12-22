import { HttpError } from '../utilerias/httpError.js'
import { opcional, validarEntero, validarId, validarLargos } from './comunes.js'

// Cuatrimestres de un programa de la UTTEC (TSU + ingeniería/licenciatura).
const MAX_CUATRIMESTRE = 11

// Cuatrimestres en los que un alumno puede estar en Educación Dual según el plan de estudios:
// plan 2020 del 6º al 8º; plan 2024 (y posteriores) del 3º al 8º. El front ofrece las mismas opciones.
export function rangoCuatrimestreDual(version) {
  return String(version ?? '').trim().startsWith('2020') ? { min: 6, max: 8 } : { min: 3, max: 8 }
}

export function validarCuatrimestrePorPlan(cuatrimestre, version) {
  const { min, max } = rangoCuatrimestreDual(version)
  if (cuatrimestre < min || cuatrimestre > max) {
    throw new HttpError(400, `Para el plan ${version ?? 'de tu programa'} el cuatrimestre debe estar entre ${min}º y ${max}º`)
  }
}

// POST /alumno/perfil (el propio alumno) y POST /enlace/alumnos (el Enlace, con id_persona)
export const validarPerfilAlumno = (b = {}, { conPersona = false } = {}) => ({
  ...(conPersona ? { id_persona: validarId(b.id_persona, 'id_persona') } : {}),
  id_programa: validarId(b.id_programa, 'Programa educativo'),
  cuatrimestre_actual: validarEntero(b.cuatrimestre_actual, 'Cuatrimestre', { min: 1, max: MAX_CUATRIMESTRE }),
})

// PUT /enlace/alumnos/:id/programa: además del programa y el cuatrimestre, la razón del cambio (obligatoria)
export function validarCambioPrograma(b = {}) {
  const d = { ...validarPerfilAlumno(b), razon: opcional(b.razon) }
  if (!d.razon || d.razon.length < 10) throw new HttpError(400, 'Escribe la razón del cambio (al menos 10 caracteres)')
  validarLargos([['La razón', d.razon, 2000]])
  return d
}
