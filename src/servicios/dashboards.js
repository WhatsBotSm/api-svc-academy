import * as alumnoDao from '../dao/alumno.js'
import * as asignacionesDao from '../dao/asignaciones.js'
import * as empresasDao from '../dao/empresas.js'
import * as solicitudesDao from '../dao/solicitudes.js'
import { listarAsignaciones } from './asignaciones.js'

// GET /alumno/dashboard (misma forma que el boceto)
export async function alumno(user, idTrackingReq) {
  const [activa = null] = await listarAsignaciones(user, { estatus: 'ACTIVA' }, idTrackingReq)
  const solicitud = await solicitudesDao.ultimaDeAlumno(user.id_alumno)
  const [formatos, materias] = activa
    ? await Promise.all([asignacionesDao.formatosDe(activa.id_asignacion), asignacionesDao.contarMaterias(activa.id_asignacion)])
    : [[], 0]
  return {
    asignacion: activa,
    solicitud,
    // La unidad económica ya lo aceptó y falta que el Enlace lo asigne (no cuenta si su estancia ahí ya terminó)
    aceptado_sin_asignar: !activa && solicitud?.estatus === 'ACEPTADA' &&
      !(await asignacionesDao.tuvoEnEmpresa(user.id_alumno, solicitud.id_empresa)),
    materias,
    evaluaciones_pendientes: formatos.filter((f) => f.clave === 'N' && f.estatus_evaluacion !== 'EVALUADO').length,
    formatos_rechazados: formatos.filter((f) => f.estatus === 'RECHAZADO').length,
    formatos,
  }
}

// GET /enlace/dashboard
export async function enlace() {
  const [alumnos_sin_asignar, empresas_con_cupo, solicitudes_abiertas, indicadores] = await Promise.all([
    alumnoDao.contarSinAsignar(),
    empresasDao.contarConCupo(),
    solicitudesDao.contarAbiertas(),
    asignacionesDao.indicadoresEnlace(),
  ])
  return { alumnos_sin_asignar, empresas_con_cupo, solicitudes_abiertas, ...indicadores }
}
