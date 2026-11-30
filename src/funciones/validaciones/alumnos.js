import { validarEntero, validarId } from './comunes.js'

// Cuatrimestres de un programa de la UTTEC (TSU + ingeniería/licenciatura).
const MAX_CUATRIMESTRE = 11

// POST /alumno/perfil (el propio alumno) y POST /enlace/alumnos (el Enlace, con id_persona)
export const validarPerfilAlumno = (b = {}, { conPersona = false } = {}) => ({
  ...(conPersona ? { id_persona: validarId(b.id_persona, 'id_persona') } : {}),
  id_programa: validarId(b.id_programa, 'Programa educativo'),
  cuatrimestre_actual: validarEntero(b.cuatrimestre_actual, 'Cuatrimestre', { min: 1, max: MAX_CUATRIMESTRE }),
})
