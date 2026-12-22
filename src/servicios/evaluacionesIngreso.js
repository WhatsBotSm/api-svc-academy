import * as alumnoDao from '../dao/alumno.js'
import * as evaluacionesDao from '../dao/evaluacionesIngreso.js'
import * as solicitudesDao from '../dao/solicitudes.js'
import { HttpError } from '../funciones/utilerias/httpError.js'
import { validarId } from '../funciones/validaciones/comunes.js'
import {
  TIPOS_EVALUACION_INGRESO, validarEvaluacionIngreso, validarTipoEvaluacion,
} from '../funciones/validaciones/evaluacionesIngreso.js'
import { resolverNombres } from './personas.js'

// Nivel mínimo aprobatorio del promedio por plan de estudios
const NIVEL_MINIMO = { 2020: 'SA', 2024: 'R' }
const minimoDe = (version) => NIVEL_MINIMO[String(version ?? '').trim().slice(0, 4)] ?? 'R'

// Dictamen de las evaluaciones de ingreso:
//   NO_APTO   si alguna tiene NA (aunque falten otras), o si con todas registradas el promedio no alcanza
//             el nivel mínimo del plan (SA en 2020, R en 2024). El alumno no puede seguir en el proceso.
//   PENDIENTE si faltan evaluaciones por registrar.
//   APTO      si están todas, sin NA y con promedio suficiente.
// SE (no la presentó) cuenta como registrada y entra al promedio con su valor de la escala.
export function dictaminar(evaluaciones, escala, promedio) {
  const version = escala[0]?.version ?? null
  const codigoMin = minimoDe(version)
  const nivelMin = escala.find((e) => e.codigo === codigoMin) ?? null
  const minimo = nivelMin ? { codigo: nivelMin.codigo, nombre: nivelMin.nombre, valor: nivelMin.valor } : null
  const conNA = evaluaciones.filter((e) => e.calificacion?.codigo === 'NA')
  if (conNA.length) {
    return { estatus: 'NO_APTO', minimo, motivo: `No acreditó: ${conNA.map((e) => e.nombre).join(', ')}. No es apto para el programa de Educación Dual.` }
  }
  const pendientes = evaluaciones.filter((e) => !e.calificacion).length
  if (pendientes) return { estatus: 'PENDIENTE', minimo, motivo: `Faltan ${pendientes} evaluación(es) por registrar.` }
  if (minimo && promedio < minimo.valor) {
    return { estatus: 'NO_APTO', minimo, motivo: `El promedio (${promedio}) no alcanza el mínimo del plan ${version}: ${minimo.codigo} ${minimo.nombre} (${minimo.valor}).` }
  }
  return { estatus: 'APTO', minimo, motivo: `Promedio ${promedio}; alcanza el mínimo ${minimo ? `${minimo.codigo} (${minimo.valor})` : ''}.` }
}

// Dictamen de un alumno, para que solicitudes y asignaciones no avancen con un alumno no apto
export async function dictamenDe(idAlumno) {
  return (await evaluacionesDe(idAlumno)).dictamen
}

// Lanza 409 si el alumno no puede continuar en el proceso. `exigirApto`: además deben estar todas registradas.
export async function exigirPuedeContinuar(idAlumno, { exigirApto = false } = {}) {
  const d = await dictamenDe(idAlumno)
  if (d.estatus === 'NO_APTO') throw new HttpError(409, `El alumno no es apto para Educación Dual. ${d.motivo}`)
  if (exigirApto && d.estatus !== 'APTO') {
    throw new HttpError(409, `Primero registra todas las evaluaciones de ingreso del alumno. ${d.motivo}`)
  }
}

// Las cinco evaluaciones del alumno: las que no tienen calificación salen como PENDIENTE.
async function evaluacionesDe(idAlumno) {
  const [filas, escala] = await Promise.all([evaluacionesDao.deAlumno(idAlumno), evaluacionesDao.escalaDeAlumno(idAlumno)])
  const evaluaciones = TIPOS_EVALUACION_INGRESO.map(({ tipo, nombre }) => {
    const f = filas.find((x) => x.tipo === tipo)
    return {
      tipo, nombre,
      estatus: f ? 'EVALUADO' : 'PENDIENTE',
      calificacion: f ? { codigo: f.codigo, nombre: f.nombre, valor: f.valor, version: f.version } : null,
      observaciones: f?.observaciones ?? null,
      fecha_registro: f ? (f.fecha_actualizacion ?? f.fecha_registro) : null,
    }
  })
  const evaluadas = evaluaciones.filter((e) => e.calificacion)
  const promedio = evaluadas.length
    ? Math.round((evaluadas.reduce((s, e) => s + e.calificacion.valor, 0) / evaluadas.length) * 100) / 100
    : null
  return {
    escala,
    evaluaciones,
    resumen: { total: evaluaciones.length, evaluadas: evaluadas.length, pendientes: evaluaciones.length - evaluadas.length, promedio },
    dictamen: dictaminar(evaluaciones, escala, promedio),
  }
}

// GET /enlace/solicitudes/:id: la solicitud con el desglose del alumno, su historial de solicitudes
// y sus evaluaciones de ingreso.
export async function detalleSolicitud(idTexto, idTrackingReq) {
  const s = await solicitudesDao.detalle(validarId(idTexto, 'id_solicitud'))
  if (!s) throw new HttpError(404, 'Solicitud no encontrada')
  const [perfil, historial, evaluacion, nombres, cambiosPrograma] = await Promise.all([
    alumnoDao.obtenerPerfil(s.id_alumno),
    solicitudesDao.listarDeAlumno(s.id_alumno),
    evaluacionesDe(s.id_alumno),
    resolverNombres({ persona_ids: [s.id_persona] }, idTrackingReq),
    alumnoDao.cambiosPrograma(s.id_alumno),
  ])
  const { id_persona: _p, ...solicitud } = s
  return {
    solicitud,
    alumno: { ...perfil, persona: nombres.persona(s.id_persona) },
    historial: historial.filter((h) => h.id_solicitud !== s.id_solicitud),
    cambios_programa: cambiosPrograma,
    ...evaluacion,
  }
}

// PUT /enlace/alumnos/:id/evaluaciones-ingreso/:tipo: registra o corrige la calificación. El nivel debe
// ser de la escala de la versión del programa del alumno (2020 o 2024).
export async function registrar(idTexto, tipoTexto, body, user) {
  const idAlumno = validarId(idTexto, 'id_alumno')
  const tipo = validarTipoEvaluacion(tipoTexto)
  const d = validarEvaluacionIngreso(body)
  const escala = await evaluacionesDao.escalaDeAlumno(idAlumno)
  if (!escala.length) throw new HttpError(404, 'Alumno no encontrado o su programa no tiene escala de desempeño')
  const nivel = escala.find((e) => e.codigo === d.codigo)
  if (!nivel) {
    throw new HttpError(400, `Calificación inválida para el plan ${escala[0].version}: usa ${escala.map((e) => e.codigo).join(', ')}`)
  }
  await evaluacionesDao.guardar({
    id_alumno: idAlumno, tipo, id_cat_escala: nivel.id_cat_escala, observaciones: d.observaciones, id_cat_user: user.id_cat_user,
  })
  return evaluacionesDe(idAlumno)
}

// DELETE /enlace/alumnos/:id/evaluaciones-ingreso/:tipo: la regresa a PENDIENTE
export async function quitar(idTexto, tipoTexto) {
  const idAlumno = validarId(idTexto, 'id_alumno')
  const tipo = validarTipoEvaluacion(tipoTexto)
  if (!(await evaluacionesDao.borrar(idAlumno, tipo))) throw new HttpError(404, 'Esa evaluación no tiene calificación registrada')
  return evaluacionesDe(idAlumno)
}
