import { HttpError } from '../utilerias/httpError.js'
import { opcional, texto, validarEntero, validarId, validarLargos } from './comunes.js'

const LARGO_TEXTO = 5000

function horasOpcionales(v) {
  if (v === undefined || v === null || v === '') return null
  const n = typeof v === 'string' ? Number(v) : v
  if (typeof n !== 'number' || !Number.isFinite(n) || n < 0 || n >= 10000) throw new HttpError(400, 'Horas de dedicación inválidas')
  return Math.round(n * 100) / 100 // numeric(6,2)
}

// POST /asignaciones/:id/actividades y PUT /actividades/:id (en el PUT el parcial no cambia)
export function validarActividad(b = {}, { conParcial = true } = {}) {
  const d = {
    descripcion_actividad: texto(b.descripcion_actividad),
    entregable: opcional(b.entregable),
    horas_dedicacion: horasOpcionales(b.horas_dedicacion),
    id_cat_competencia: validarId(b.id_cat_competencia, 'Competencia'),
    id_asignatura: validarId(b.id_asignatura, 'Asignatura'),
    ...(conParcial ? { parcial: validarEntero(b.parcial, 'Parcial', { min: 1, max: 3 }) } : {}),
  }
  if (!d.descripcion_actividad) throw new HttpError(400, 'Describe la actividad')
  validarLargos([['La descripción', d.descripcion_actividad, LARGO_TEXTO], ['El entregable', d.entregable, LARGO_TEXTO]])
  return d
}

// POST /asignaciones/:id/puestos y PUT /puestos/:id (formato M)
export function validarPuesto(b = {}) {
  const d = {
    nombre: texto(b.nombre),
    cuatrimestre: b.cuatrimestre == null || b.cuatrimestre === '' ? null : validarEntero(b.cuatrimestre, 'Cuatrimestre', { min: 1, max: 11 }),
    periodo: opcional(b.periodo),
    objetivo: opcional(b.objetivo),
    requerimientos: opcional(b.requerimientos),
    actividades: opcional(b.actividades),
    conocimientos_teoricos: opcional(b.conocimientos_teoricos),
    conocimientos_procedimentales: opcional(b.conocimientos_procedimentales),
    conocimientos_actitudinales: opcional(b.conocimientos_actitudinales),
  }
  if (!d.nombre) throw new HttpError(400, 'El nombre del puesto es obligatorio')
  validarLargos([
    ['El nombre', d.nombre, 200], ['El periodo', d.periodo, 50],
    ...['objetivo', 'requerimientos', 'actividades', 'conocimientos_teoricos', 'conocimientos_procedimentales', 'conocimientos_actitudinales']
      .map((k) => [`El campo ${k}`, d[k], LARGO_TEXTO]),
  ])
  return d
}

// PUT /formatos/:id/retroalimentacion
export function validarRetroalimentacion(b = {}) {
  const r = texto(b.retroalimentacion) || null
  if (r && r.length > LARGO_TEXTO) throw new HttpError(400, 'La retroalimentación es demasiado larga')
  return r
}

// PUT /asignaciones/:id/cierre-o
export function validarCierreO(b = {}) {
  if (!Array.isArray(b.calificaciones)) throw new HttpError(400, 'Envía las calificaciones por asignatura')
  const calificaciones = b.calificaciones.map((x) => ({ id_asignatura: validarId(x?.id_asignatura, 'Asignatura'), codigo: texto(x?.codigo) }))
  const retroalimentacion_final = texto(b.retroalimentacion_final) || null
  if (retroalimentacion_final && retroalimentacion_final.length > LARGO_TEXTO) throw new HttpError(400, 'La retroalimentación final es demasiado larga')
  return { calificaciones, retroalimentacion_final }
}
