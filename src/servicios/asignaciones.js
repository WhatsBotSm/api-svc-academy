import * as asignacionesDao from '../dao/asignaciones.js'
import { HttpError } from '../funciones/utilerias/httpError.js'
import { resolverNombres } from './personas.js'

// Qué asignaciones puede ver cada rol (propuesta técnica §6: identidad + rol + relación con el recurso).
export function relacionDe(user) {
  switch (user.rol) {
    case 'ALUMNO': return { id_alumno: user.id_alumno }
    case 'MENTOR_UE': return { id_mentor_ue: user.id_personal_dual }
    case 'MENTOR_ACADEMICO': return { id_mentor_academico: user.id_personal_dual }
    case 'ENLACE_DUAL': return null // todas
    default: throw new HttpError(403, 'Tu rol no puede realizar esta acción')
  }
}

// Misma salida que listarAsignaciones() del boceto; los nombres de alumno y mentores vienen de personal.
export async function listarAsignaciones(user, { estatus, idAsignacion } = {}, idTrackingReq) {
  const filas = await asignacionesDao.listar({ relacion: relacionDe(user), estatus, idAsignacion })
  const nombres = await resolverNombres({
    persona_ids: filas.map((f) => f.id_persona_alumno),
    personal_dual_ids: filas.flatMap((f) => [f.id_mentor_ue, f.id_personal_dual]),
  }, idTrackingReq)
  return filas.map((f) => ({
    id_asignacion: f.id_asignacion,
    id_alumno: f.id_alumno,
    matricula: f.matricula,
    cuatrimestre: f.cuatrimestre,
    cuatrimestre_actual: f.cuatrimestre_actual,
    estatus: f.estatus,
    id_empresa: f.id_empresa,
    empresa: f.empresa,
    programa: f.nombre_carrera,
    version: f.version,
    proyecto: f.nombre_proyecto,
    duracion_estancia_dual: f.duracion_estancia_dual,
    dias_asistencia: f.dias_asistencia,
    horario: f.horario,
    id_personal_dual: f.id_personal_dual,
    id_mentor_ue: f.id_mentor_ue,
    parciales_pendientes: f.parciales_pendientes,
    formatos_en_revision: f.formatos_en_revision,
    alumno: nombres.persona(f.id_persona_alumno),
    mentor_ue: f.id_mentor_ue ? nombres.mentor(f.id_mentor_ue) : null,
    mentor_academico: f.id_personal_dual ? nombres.mentor(f.id_personal_dual) : null,
  }))
}
