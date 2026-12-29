import { db } from '../configuraciones/baseDatos.js'
import * as asignacionesDao from '../dao/asignaciones.js'
import * as asignaturasDao from '../dao/asignaturas.js'
import * as expedienteDao from '../dao/expediente.js'
import * as solicitudesDao from '../dao/solicitudes.js'
import { calificacionesPorParcial } from '../funciones/evaluacion/calificaciones.js'
import { listarPersonalDual, obtenerPersonalDual } from '../funciones/personal/clientePersonal.js'
import { HttpError } from '../funciones/utilerias/httpError.js'
import { validarId } from '../funciones/validaciones/comunes.js'
import { validarAsignacion, validarEstanciaPorPlan, validarEstatusAsignacion, validarMentores, validarProyecto } from '../funciones/validaciones/asignaciones.js'
import { exigirPuedeContinuar } from './evaluacionesIngreso.js'
import { resolverNombres } from './personas.js'

const CLAVES_FORMATO = ['K', 'L', 'M', 'N', 'O'] // N = Ñ (Reporte de actividades, uno por parcial)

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
export async function listarAsignaciones(user, { estatus, idAsignacion, idsAsignacion } = {}, idTrackingReq) {
  const filas = await asignacionesDao.listar({ relacion: relacionDe(user), estatus, idAsignacion, idsAsignacion })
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
    // Sin iniciativa, el nombre del proyecto lo captura el alumno
    proyecto: f.nombre_proyecto ?? f.proyecto_alumno ?? null,
    proyecto_editable: f.id_iniciativa_empresa == null && f.estatus === 'ACTIVA',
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

// GET /enlace/asignaciones?estatus=
export const listarParaEnlace = (user, query = {}, idTrackingReq) =>
  listarAsignaciones(user, { estatus: validarEstatusAsignacion(query.estatus, { opcionalVacio: true }) }, idTrackingReq)

// El mentor existe en personal, es del tipo correcto, está activo y (el de UE) pertenece a la empresa.
// Se consulta ANTES de abrir la transacción para no tener bloqueos mientras se espera a personal.
async function validarMentor(idPersonalDual, tipo, idEmpresa, idTrackingReq) {
  const m = await obtenerPersonalDual(idPersonalDual, idTrackingReq)
  if (!m || m.tipo !== tipo) throw new HttpError(400, tipo === 'MENTOR_UE' ? 'Mentor de UE inválido' : 'Mentor Académico inválido')
  if (!m.activo) throw new HttpError(409, 'La cuenta de ese mentor está desactivada')
  if (tipo === 'MENTOR_UE' && m.id_empresa !== idEmpresa) {
    throw new HttpError(400, 'El Mentor de UE no pertenece a la unidad económica de la asignación')
  }
}

// El Mentor de UE no se elige: es el primero con cuenta activa de la unidad económica. null si no tiene.
async function mentorDeEmpresa(idEmpresa, idTrackingReq) {
  const mentores = (await listarPersonalDual({ tipo: 'MENTOR_UE', id_empresa: idEmpresa }, idTrackingReq)) ?? []
  return mentores.filter((m) => m.activo).sort((a, b) => a.id_personal_dual - b.id_personal_dual)[0]?.id_personal_dual ?? null
}

const exigirMentorDeEmpresa = (idMentorUe, idDeEmpresa) => {
  if (idMentorUe !== idDeEmpresa) throw new HttpError(400, 'El Mentor de UE no se puede elegir: es el que tiene registrado la unidad económica')
}

// POST /enlace/asignaciones (propuesta técnica §9.1: al formalizar la asignación se generan las
// estructuras de evaluación del cuatrimestre: K, L, M, O y un reporte Ñ por cada uno de los 3 parciales).
// `mentorUe` lo pasa el seed, que ya lo conoce y corre sin api-svc-personal; nunca viene de la petición.
export async function crearAsignacion(user, body, idTrackingReq, { mentorUe } = {}) {
  const d = validarAsignacion(body)
  if (d.id_mentor_ue) await validarMentor(d.id_mentor_ue, 'MENTOR_UE', d.id_empresa, idTrackingReq)
  const idMentorUe = mentorUe ?? await mentorDeEmpresa(d.id_empresa, idTrackingReq)
  if (d.id_personal_dual) await validarMentor(d.id_personal_dual, 'MENTOR_ACADEMICO', null, idTrackingReq)

  return db.tx(async (t) => {
    const alumno = await asignacionesDao.bloquearAlumno(d.id_alumno, t)
    if (!alumno) throw new HttpError(404, 'Alumno no encontrado')
    if (alumno.estatus !== 'ACTIVO') throw new HttpError(409, 'El alumno no está activo')
    // Solo se asigna a un alumno apto: con todas sus evaluaciones de ingreso registradas, sin NA y con promedio
    // suficiente. Va después de buscar al alumno para que uno inexistente responda 404 y no 409.
    await exigirPuedeContinuar(d.id_alumno, { exigirApto: true })
    validarEstanciaPorPlan(d, alumno)
    if (await asignacionesDao.activaDeAlumno(d.id_alumno, t)) throw new HttpError(409, 'El alumno ya tiene una asignación activa')
    if (await asignacionesDao.vigenteEnCuatrimestre(d.id_alumno, d.cuatrimestre, t)) {
      throw new HttpError(409, 'El alumno ya tiene una asignación en ese cuatrimestre')
    }

    const empresa = await asignacionesDao.bloquearEmpresa(d.id_empresa, t)
    if (!empresa || !empresa.activo) throw new HttpError(404, 'Unidad económica no encontrada o inactiva')
    if (empresa.cupo_actual <= 0) throw new HttpError(409, 'La unidad económica no tiene cupo disponible')
    // Solo se asigna a la unidad económica que ya lo aceptó
    const solicitud = await solicitudesDao.vigenteDeAlumno(d.id_alumno, t)
    if (solicitud?.estatus !== 'ACEPTADA') {
      throw new HttpError(409, 'Asignación pendiente: la unidad económica todavía no acepta al alumno')
    }
    if (solicitud.id_empresa !== d.id_empresa) {
      throw new HttpError(409, `El alumno fue aceptado en ${solicitud.empresa}; solo puede asignarse a esa unidad económica`)
    }
    if (!idMentorUe) throw new HttpError(409, 'La unidad económica no tiene un Mentor de UE con cuenta activa')
    if (d.id_mentor_ue) exigirMentorDeEmpresa(d.id_mentor_ue, idMentorUe)

    if (d.id_iniciativa_empresa) {
      const ini = await asignacionesDao.bloquearIniciativa(d.id_iniciativa_empresa, t)
      if (!ini || ini.id_empresa !== d.id_empresa) throw new HttpError(400, 'La iniciativa no pertenece a la unidad económica')
      if ((await asignacionesDao.contarActivasDeIniciativa(ini.id_iniciativa_empresa, t)) >= (ini.cupo_por_iniciativa ?? 0)) {
        throw new HttpError(409, 'La iniciativa ya no tiene cupo')
      }
    }

    const validas = await asignaturasDao.contarDePrograma(d.ids_asignaturas, alumno.id_cat_programa_educativo, t)
    if (validas !== d.ids_asignaturas.length) throw new HttpError(400, 'Hay materias que no pertenecen al programa educativo del alumno')
    if ((await asignaturasDao.contarDeCuatrimestre(d.ids_asignaturas, d.cuatrimestre, t)) !== d.ids_asignaturas.length) {
      throw new HttpError(400, `Hay materias que no son del ${d.cuatrimestre}º cuatrimestre`)
    }

    const claves = new Set((await asignacionesDao.catalogoFormatos(t)).map((f) => f.clave))
    const faltan = CLAVES_FORMATO.filter((c) => !claves.has(c))
    if (faltan.length) {
      console.error(idTrackingReq ?? '-', `cat_formato incompleto, faltan: ${faltan.join(', ')}`)
      throw new HttpError(500, 'Falta cargar el catálogo de formatos (K, L, M, Ñ y O); avisa al administrador')
    }

    const a = await asignacionesDao.crear(
      { ...d, id_mentor_ue: idMentorUe, duracion_estancia_dual: `${d.cuatrimestres_estancia} cuatrimestres` },
      alumno.id_cat_programa_educativo, t,
    )
    await asignacionesDao.agregarAsignaturas(a.id_asignacion, d.ids_asignaturas, t)
    await asignacionesDao.crearFormatos(a.id_asignacion, t)
    await asignacionesDao.recalcularCupo(d.id_empresa, t)
    await asignacionesDao.registrarBitacora(a.id_asignacion, user.id_cat_user, 'ASIGNACION_CREADA',
      `Asignación creada: empresa ${d.id_empresa}, cuatrimestre ${d.cuatrimestre}, ${d.ids_asignaturas.length} materia(s); se generaron K, L, M, O y Ñ ×3 parciales.`, t)
    return a
  })
}

// PUT /enlace/asignaciones/:id/mentores
export async function cambiarMentores(user, idTexto, body, idTrackingReq) {
  const id = validarId(idTexto, 'id_asignacion')
  const d = validarMentores(body)
  const actual = await asignacionesDao.buscar(id)
  if (!actual) throw new HttpError(404, 'Asignación no encontrada')
  if (d.id_mentor_ue) {
    await validarMentor(d.id_mentor_ue, 'MENTOR_UE', actual.id_empresa, idTrackingReq)
    exigirMentorDeEmpresa(d.id_mentor_ue, await mentorDeEmpresa(actual.id_empresa, idTrackingReq))
  }
  if (d.id_personal_dual) await validarMentor(d.id_personal_dual, 'MENTOR_ACADEMICO', null, idTrackingReq)

  return db.tx(async (t) => {
    const a = await asignacionesDao.bloquear(id, t)
    if (d.id_personal_dual && d.id_personal_dual !== a.id_personal_dual) {
      await asignacionesDao.actualizarMentor(id, 'id_personal_dual', d.id_personal_dual, t)
      await asignacionesDao.registrarBitacora(id, user.id_cat_user, 'MENTOR_ACADEMICO_ASIGNADO',
        `Mentor Académico: ${a.id_personal_dual ?? 'ninguno'} → ${d.id_personal_dual}`, t)
    }
    if (d.id_mentor_ue && d.id_mentor_ue !== a.id_mentor_ue) {
      await asignacionesDao.actualizarMentor(id, 'id_mentor_ue', d.id_mentor_ue, t)
      await asignacionesDao.registrarBitacora(id, user.id_cat_user, 'MENTOR_UE_ASIGNADO',
        `Mentor de UE: ${a.id_mentor_ue ?? 'ninguno'} → ${d.id_mentor_ue}`, t)
    }
    return asignacionesDao.buscar(id, t)
  })
}

// PUT /enlace/asignaciones/:id/estatus. Al dejar de estar ACTIVA libera cupo; reactivarla exige cupo en la
// empresa y en la iniciativa, y que el alumno no tenga otra asignación activa.
export async function cambiarEstatus(user, idTexto, body = {}) {
  const id = validarId(idTexto, 'id_asignacion')
  const estatus = validarEstatusAsignacion(body.estatus)
  const previa = await asignacionesDao.buscar(id)
  if (!previa) throw new HttpError(404, 'Asignación no encontrada')

  return db.tx(async (t) => {
    const alumno = await asignacionesDao.bloquearAlumno(previa.id_alumno, t)
    const empresa = await asignacionesDao.bloquearEmpresa(previa.id_empresa, t)
    const a = await asignacionesDao.bloquear(id, t)
    if (a.estatus === estatus) return a

    if (estatus === 'ACTIVA') {
      if (alumno.estatus !== 'ACTIVO') throw new HttpError(409, 'El alumno no está activo')
      if (await asignacionesDao.otraActivaDeAlumno(a.id_alumno, id, t)) throw new HttpError(409, 'El alumno ya tiene otra asignación activa')
      if (!empresa.activo || empresa.cupo_actual <= 0) throw new HttpError(409, 'Sin cupo para reactivar')
      if (a.id_iniciativa_empresa) {
        const ini = await asignacionesDao.bloquearIniciativa(a.id_iniciativa_empresa, t)
        if ((await asignacionesDao.contarActivasDeIniciativa(ini.id_iniciativa_empresa, t)) >= (ini.cupo_por_iniciativa ?? 0)) {
          throw new HttpError(409, 'La iniciativa ya no tiene cupo para reactivar')
        }
      }
    }
    const fila = await asignacionesDao.actualizarEstatus(id, estatus, t)
    await asignacionesDao.recalcularCupo(a.id_empresa, t)
    await asignacionesDao.registrarBitacora(id, user.id_cat_user, 'ASIGNACION_ESTATUS', `Estatus: ${a.estatus} → ${estatus}`, t)
    return fila
  })
}

// PUT /asignaciones/:id/proyecto (alumno): nombre del proyecto cuando se le asignó sin iniciativa
export async function actualizarProyecto(user, idTexto, body) {
  const id = validarId(idTexto, 'id_asignacion')
  const nombre = validarProyecto(body)
  return db.tx(async (t) => {
    await asignacionVisible(user, id, t)
    const a = await asignacionesDao.bloquear(id, t)
    if (a.estatus !== 'ACTIVA') throw new HttpError(409, 'La asignación ya no está activa')
    if (a.id_iniciativa_empresa) throw new HttpError(409, 'El nombre del proyecto es el de la iniciativa de la unidad económica y no se puede modificar')
    if (a.proyecto_alumno !== nombre) {
      await asignacionesDao.actualizarProyecto(id, nombre, t)
      await asignacionesDao.registrarBitacora(id, user.id_cat_user, 'PROYECTO_ACTUALIZADO', `Proyecto: ${a.proyecto_alumno ?? 'ninguno'} → ${nombre}`, t)
    }
    return { proyecto: nombre }
  })
}

// GET /enlace/asignaciones/:id/bitacora
export async function bitacora(idTexto) {
  const id = validarId(idTexto, 'id_asignacion')
  if (!(await asignacionesDao.buscar(id))) throw new HttpError(404, 'Asignación no encontrada')
  return asignacionesDao.bitacoraDe(id)
}

// Devuelve la asignación (fila completa) solo si el usuario tiene relación con ella: el alumno la suya, cada
// mentor las que tiene a cargo, el Enlace todas (propuesta técnica §6). 404 si no existe, 403 si no es suya.
export async function asignacionVisible(user, idAsignacion, x) {
  const a = await asignacionesDao.buscar(idAsignacion, x)
  if (!a) throw new HttpError(404, 'Asignación no encontrada')
  const relacion = relacionDe(user)
  const ok = relacion === null ||
    ('id_alumno' in relacion && relacion.id_alumno != null && a.id_alumno === relacion.id_alumno) ||
    ('id_mentor_ue' in relacion && relacion.id_mentor_ue != null && a.id_mentor_ue === relacion.id_mentor_ue) ||
    ('id_mentor_academico' in relacion && relacion.id_mentor_academico != null && a.id_personal_dual === relacion.id_mentor_academico)
  if (!ok) throw new HttpError(403, 'No tienes relación con esta asignación')
  return a
}

// GET /mis-asignaciones
export const misAsignaciones = (user, idTrackingReq) => listarAsignaciones(user, {}, idTrackingReq)

// GET /asignaciones/:id (misma forma que el boceto)
export async function detalle(user, idTexto, idTrackingReq) {
  const id = validarId(idTexto, 'id_asignacion')
  const a = await asignacionVisible(user, id)
  const [asignaturas, formatos, puestos, escala, competencias, planeacion, actividades, [resumen]] = await Promise.all([
    expedienteDao.asignaturasDe(id),
    expedienteDao.formatosDe(id),
    expedienteDao.puestosDe(id),
    expedienteDao.escalaDe(id),
    expedienteDao.competenciasDe(id, a.id_cat_programa_educativo),
    expedienteDao.temasDe(id),
    expedienteDao.actividadesDe(id),
    listarAsignaciones(user, { idAsignacion: id }, idTrackingReq),
  ])
  return {
    ...resumen,
    asignaturas,
    formatos,
    puestos,
    escala,
    competencias,
    planeacion,
    calificaciones: calificacionesPorParcial(actividades, escala, asignaturas),
    _estatus: a.estatus,
  }
}
