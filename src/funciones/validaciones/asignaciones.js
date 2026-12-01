import { HttpError } from '../utilerias/httpError.js'
import { opcional, validarEntero, validarId, validarLargos } from './comunes.js'

export const ESTATUS_ASIGNACION = ['ACTIVA', 'FINALIZADA', 'CANCELADA']
const MAX_MATERIAS = 30

const idOpcional = (v, nombre) => (v == null || v === '' ? null : validarId(v, nombre))
const textoONumero = (v) => (typeof v === 'number' && Number.isFinite(v) ? String(v) : opcional(v))

// POST /enlace/asignaciones
export function validarAsignacion(b = {}) {
  if (!Array.isArray(b.ids_asignaturas) || b.ids_asignaturas.length === 0) {
    throw new HttpError(400, 'Selecciona al menos una materia de la estancia')
  }
  if (b.ids_asignaturas.length > MAX_MATERIAS) throw new HttpError(400, `Máximo ${MAX_MATERIAS} materias por asignación`)
  const d = {
    id_alumno: validarId(b.id_alumno, 'Alumno'),
    id_empresa: validarId(b.id_empresa, 'Unidad económica'),
    id_iniciativa_empresa: idOpcional(b.id_iniciativa_empresa, 'Iniciativa'),
    id_mentor_ue: idOpcional(b.id_mentor_ue, 'Mentor de UE'),
    id_personal_dual: idOpcional(b.id_personal_dual, 'Mentor Académico'),
    cuatrimestre: validarEntero(b.cuatrimestre, 'Cuatrimestre', { min: 1, max: 11 }),
    duracion_estancia_dual: textoONumero(b.duracion_estancia_dual),
    dias_asistencia: opcional(b.dias_asistencia),
    horario: opcional(b.horario),
    ids_asignaturas: [...new Set(b.ids_asignaturas.map((v) => validarId(v, 'Materia')))],
  }
  validarLargos([['La duración', d.duracion_estancia_dual, 50], ['Los días de asistencia', d.dias_asistencia, 100], ['El horario', d.horario, 100]])
  return d
}

// PUT /enlace/asignaciones/:id/mentores: al menos uno de los dos
export function validarMentores(b = {}) {
  const d = {
    id_personal_dual: idOpcional(b.id_personal_dual, 'Mentor Académico'),
    id_mentor_ue: idOpcional(b.id_mentor_ue, 'Mentor de UE'),
  }
  if (!d.id_personal_dual && !d.id_mentor_ue) throw new HttpError(400, 'Indica el Mentor Académico o el Mentor de UE')
  return d
}

// PUT /enlace/asignaciones/:id/estatus y filtro ?estatus=
export function validarEstatusAsignacion(valor, { opcionalVacio = false } = {}) {
  if (opcionalVacio && (valor === undefined || valor === '')) return null
  if (!ESTATUS_ASIGNACION.includes(valor)) throw new HttpError(400, 'Estatus inválido')
  return valor
}
