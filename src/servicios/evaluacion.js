import { db } from '../configuraciones/baseDatos.js'
import * as actividadesDao from '../dao/actividades.js'
import * as asignacionesDao from '../dao/asignaciones.js'
import * as expedienteDao from '../dao/expediente.js'
import * as formatosDao from '../dao/formatos.js'
import {
  PARCIALES, calificacionesPorParcial, evaluaLaUnidadEconomica, nivelMasCercano, promedio, valorDe,
} from '../funciones/evaluacion/calificaciones.js'
import { HttpError } from '../funciones/utilerias/httpError.js'
import { texto, validarEntero, validarId } from '../funciones/validaciones/comunes.js'
import { validarCierreO, validarRetroalimentacion } from '../funciones/validaciones/actividades.js'
import { asignacionVisible } from './asignaciones.js'

// Evaluación por parcial y asignatura del Mentor de la Unidad Económica (propuesta técnica §8.2, §9.2 y §9.3).
// Califica solo las asignaturas UE; los parciales se cierran en orden y un parcial cerrado no se vuelve a
// evaluar. Las IE (y las sin clasificar) se muestran pero no las califica el Mentor de UE.

async function exigirMentorUe(user, idAsignacion, t) {
  const a = await asignacionVisible(user, idAsignacion, t) // 403 si no es su asignación
  if (user.rol !== 'MENTOR_UE') throw new HttpError(403, 'Solo el Mentor de la Unidad Económica asignado puede evaluar')
  if (a.estatus !== 'ACTIVA') throw new HttpError(409, 'La asignación ya no está activa; no se puede evaluar')
  return a
}

// GET /asignaciones/:id/evaluacion/:parcial (misma forma que el boceto, con el ámbito de cada asignatura)
export async function evaluacionDeParcial(user, idTexto, parcialTexto) {
  const id = validarId(idTexto, 'id_asignacion')
  const parcial = validarEntero(parcialTexto, 'Parcial', { min: 1, max: 3 })
  await asignacionVisible(user, id)
  const rel = (await actividadesDao.formatosNyO(id)).find((f) => f.clave === 'N' && f.parcial === parcial)
  if (!rel) throw new HttpError(404, 'Parcial no encontrado')
  const [escala, acts, asignaturas] = await Promise.all([
    expedienteDao.escalaDe(id), expedienteDao.actividadesDe(id, parcial), expedienteDao.asignaturasDe(id),
  ])
  const comps = new Map()
  for (const x of acts) {
    if (!comps.has(x.id_cat_competencia)) {
      comps.set(x.id_cat_competencia, { id_cat_competencia: x.id_cat_competencia, no_competencia: x.no_competencia, descripcion_competencia: x.descripcion_competencia, asignaturas: new Map() })
    }
    const c = comps.get(x.id_cat_competencia)
    if (!c.asignaturas.has(x.id_asignatura)) {
      c.asignaturas.set(x.id_asignatura, {
        id_asignatura: x.id_asignatura, clave: x.clave_asignatura, nombre: x.nombre_asignatura,
        ambito_evaluacion: x.ambito_evaluacion, la_evalua_el_mentor_ue: evaluaLaUnidadEconomica(x), actividades: [],
      })
    }
    c.asignaturas.get(x.id_asignatura).actividades.push({ ...x, valor: valorDe(escala, x.desempeno) })
  }
  const deUe = acts.filter(evaluaLaUnidadEconomica)
  return {
    formato: {
      id_rel: rel.id_rel, parcial, estatus: rel.estatus, estatus_evaluacion: rel.estatus_evaluacion,
      observaciones: rel.observaciones, retroalimentacion: rel.retroalimentacion, contenido: rel.contenido,
    },
    escala,
    competencias: [...comps.values()].map((c) => ({ ...c, asignaturas: [...c.asignaturas.values()] })),
    calificaciones: calificacionesPorParcial(acts, escala, asignaturas)[parcial],
    // Solo cuenta lo que califica el Mentor de UE
    todas_calificadas: acts.length > 0 && deUe.every((x) => x.desempeno),
  }
}

// PUT /actividades/:id/desempeno (Mentor de UE). desempeno: código de la escala o null para quitarla.
export async function calificar(user, idTexto, body = {}) {
  const desempeno = body.desempeno === null || body.desempeno === '' ? null : texto(body.desempeno)
  return db.tx(async (t) => {
    const act = await actividadesDao.buscar(validarId(idTexto, 'id_actividades'), t)
    if (!act) throw new HttpError(404, 'Actividad no encontrada')
    await exigirMentorUe(user, act.id_asignacion, t)
    if (!evaluaLaUnidadEconomica(act)) {
      throw new HttpError(403, act.ambito_evaluacion === 'IE'
        ? 'Esta asignatura la evalúa la Institución Educativa'
        : 'La asignatura no está clasificada como UE; pide al Enlace que la clasifique')
    }
    const rel = await actividadesDao.bloquearFormato(act.id_asignacion, 'N', act.parcial, t)
    if (rel.estatus === 'BORRADOR' || rel.estatus_evaluacion === 'EVALUADO') {
      throw new HttpError(409, 'El reporte aún no se envía o la evaluación de ese parcial ya está cerrada')
    }
    await exigirAnterioresCerrados(rel, t)
    const escala = await expedienteDao.escalaDe(act.id_asignacion, t)
    if (desempeno !== null && !escala.some((e) => e.codigo === desempeno)) {
      throw new HttpError(400, 'Nivel de desempeño no válido para la versión del programa del alumno')
    }
    await actividadesDao.marcarEvaluacionEnCurso(rel.id_rel, t)
    await actividadesDao.registrarBitacora(user.id_cat_user, 'ACTIVIDAD_CALIFICADA', `Desempeño ${desempeno ?? '(quitado)'}`, act.id_actividades, t)
    return actividadesDao.calificar(act.id_actividades, desempeno, t)
  })
}

// Los parciales se evalúan en orden: el 2 se abre con el 1 cerrado y el 3 con el 2
async function exigirAnterioresCerrados(rel, t) {
  const abiertos = await actividadesDao.parcialesAnterioresAbiertos(rel.id_asignacion, rel.parcial, t)
  if (abiertos.length) throw new HttpError(409, `Primero cierra el parcial ${abiertos[0].parcial}: los parciales se evalúan en orden`)
}

async function formatoNDelMentor(user, idTexto, t) {
  const rel = await formatosDao.bloquear(validarId(idTexto, 'id_rel'), t)
  if (!rel) throw new HttpError(404, 'Formato no encontrado')
  await exigirMentorUe(user, rel.id_asignacion, t)
  if (rel.clave !== 'N') throw new HttpError(400, 'Esto aplica al reporte de actividades (Ñ)')
  if (rel.estatus_evaluacion === 'EVALUADO') throw new HttpError(409, 'La evaluación de ese parcial ya está cerrada')
  if (rel.estatus === 'BORRADOR') throw new HttpError(409, 'El alumno aún no envía el reporte')
  await exigirAnterioresCerrados(rel, t)
  return rel
}

// PUT /formatos/:id/retroalimentacion (Mentor de UE, formato Ñ)
export async function retroalimentar(user, idTexto, body) {
  const retro = validarRetroalimentacion(body)
  return db.tx(async (t) => actividadesDao.guardarRetroalimentacion((await formatoNDelMentor(user, idTexto, t)).id_rel, retro, t))
}

// POST /formatos/:id/cerrar-evaluacion (Mentor de UE). Una vez cerrado, el parcial no se vuelve a evaluar (§9.3).
export async function cerrarParcial(user, idTexto) {
  return db.tx(async (t) => {
    const rel = await formatoNDelMentor(user, idTexto, t)
    const c = await actividadesDao.conteoParcial(rel.id_asignacion, rel.parcial, t)
    if (c.total === 0 || c.ue_sin_calificar > 0) throw new HttpError(422, 'Califica todas las actividades de asignaturas UE antes de cerrar la evaluación')
    if (!rel.retroalimentacion?.trim()) throw new HttpError(422, 'Escribe la retroalimentación general del parcial')
    await asignacionesDao.registrarBitacora(rel.id_asignacion, user.id_cat_user, 'EVALUACION_CERRADA', `Parcial ${rel.parcial}`, t)
    return actividadesDao.cerrarEvaluacion(rel.id_rel, t)
  })
}

// GET /asignaciones/:id/cierre-o: calificación final sugerida por asignatura UE (promedio de los parciales)
export async function datosCierreO(user, idTexto) {
  const id = validarId(idTexto, 'id_asignacion')
  const a = await asignacionVisible(user, id)
  const [escala, asignaturas, acts, formatos] = await Promise.all([
    expedienteDao.escalaDe(id), expedienteDao.asignaturasDe(id), expedienteDao.actividadesDe(id), actividadesDao.formatosNyO(id),
  ])
  const porParcial = calificacionesPorParcial(acts, escala, asignaturas)
  const evaluados = formatos.filter((f) => f.clave === 'N' && f.estatus_evaluacion === 'EVALUADO').length
  const o = formatos.find((f) => f.clave === 'O')
  return {
    escala,
    parciales_evaluados: evaluados,
    puede_cerrar: evaluados === PARCIALES.length && a.estatus === 'ACTIVA' && o?.estatus_evaluacion !== 'EVALUADO',
    estatus_evaluacion: o?.estatus_evaluacion ?? null,
    guardadas: o?.contenido?.calificaciones ?? null,
    // Solo las UE: las IE las califica la Institución Educativa
    asignaturas: asignaturas.filter(evaluaLaUnidadEconomica).map((s) => {
      const proms = PARCIALES.map((p) => porParcial[p].find((x) => x.id_asignatura === s.id_asignatura)?.promedio).filter((v) => v != null)
      const prom = promedio(proms)
      return { id_asignatura: s.id_asignatura, clave: s.clave, nombre: s.nombre, promedio: prom, codigo_sugerido: nivelMasCercano(escala, prom), parciales_con_calificacion: proms.length }
    }),
    asignaturas_ie: asignaturas.filter((s) => !evaluaLaUnidadEconomica(s)).map(({ id_asignatura, clave, nombre, ambito_evaluacion }) => ({ id_asignatura, clave, nombre, ambito_evaluacion })),
  }
}

// PUT /asignaciones/:id/cierre-o (Mentor de UE): calificación final de cada asignatura UE, con los 3 parciales cerrados
export async function guardarCierreO(user, idTexto, body) {
  const id = validarId(idTexto, 'id_asignacion')
  const d = validarCierreO(body)
  return db.tx(async (t) => {
    await exigirMentorUe(user, id, t)
    const o = await actividadesDao.bloquearFormato(id, 'O', 0, t)
    if (!o) throw new HttpError(404, 'La asignación no tiene formato O')
    if (o.estatus_evaluacion === 'EVALUADO') throw new HttpError(409, 'El cierre del cuatrimestre ya se capturó')
    const evaluados = (await actividadesDao.formatosNyO(id, t)).filter((f) => f.clave === 'N' && f.estatus_evaluacion === 'EVALUADO').length
    if (evaluados < PARCIALES.length) {
      throw new HttpError(409, 'Las calificaciones del formato O solo se capturan al cierre del cuatrimestre, con los 3 parciales evaluados')
    }
    const [escala, asignaturas] = await Promise.all([expedienteDao.escalaDe(id, t), expedienteDao.asignaturasDe(id, t)])
    const calif = {}
    for (const s of asignaturas.filter(evaluaLaUnidadEconomica)) {
      const item = d.calificaciones.find((x) => x.id_asignatura === s.id_asignatura)
      if (!item || !escala.some((e) => e.codigo === item.codigo)) {
        throw new HttpError(400, 'Falta una calificación válida para todas las asignaturas UE de la estancia')
      }
      calif[s.id_asignatura] = { codigo: item.codigo, valor: valorDe(escala, item.codigo) }
    }
    await asignacionesDao.registrarBitacora(id, user.id_cat_user, 'CIERRE_CUATRIMESTRE', 'Calificaciones finales del formato O capturadas', t)
    return actividadesDao.guardarCierreO(o.id_rel, { calificaciones: calif, retroalimentacion_final: d.retroalimentacion_final }, t)
  })
}
