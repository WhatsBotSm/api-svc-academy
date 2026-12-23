import { HttpError } from '../utilerias/httpError.js'
import { opcional, texto, validarBooleanoOpcional, validarEntero, validarId, validarLargos } from './comunes.js'

// La propuesta técnica (§9.5) define escalas de desempeño solo para los programas versión 2020 y 2024.
export const VERSIONES_PROGRAMA = ['2020', '2024']

// Quién evalúa la asignatura (Anexo C): IE = Institución Educativa, UE = Unidad Económica (migración 002)
export const AMBITOS_EVALUACION = ['IE', 'UE']

// Evidencia o producto de la asignatura (migración 004). El reporte técnico solo va en el cuatrimestre
// final de cada versión del plan.
export const EVIDENCIAS = ['PORTAFOLIO_EVIDENCIAS', 'REPORTE_TECNICO']
export const CUATRIMESTRE_REPORTE_TECNICO = { 2020: 11, 2024: 10 }

const textoONumero = (v) => (typeof v === 'number' && Number.isFinite(v) ? String(v) : opcional(v))

// Duración (en cuatrimestres) que exige cada versión del programa educativo
export const DURACION_POR_VERSION = { 2020: 5, 2024: 8 }

// POST /enlace/programas y PUT /enlace/programas/:id
export function validarPrograma(b = {}) {
  const d = {
    division: texto(b.division),
    nombre_carrera: texto(b.nombre_carrera),
    duracion: textoONumero(b.duracion),
    version: typeof b.version === 'number' ? String(b.version) : texto(b.version),
    activo: validarBooleanoOpcional(b.activo, 'Activo'),
  }
  if (!d.division || !d.nombre_carrera || !d.duracion || !VERSIONES_PROGRAMA.includes(d.version)) {
    throw new HttpError(400, 'Datos del programa incompletos (división académica, programa educativo, duración y versión 2020 o 2024)')
  }
  validarLargos([['La división académica', d.division, 150], ['El nombre del programa educativo', d.nombre_carrera, 200]])
  const esperada = DURACION_POR_VERSION[d.version]
  if (Number(d.duracion) !== esperada) {
    throw new HttpError(400, `La duración de un programa versión ${d.version} debe ser de ${esperada} cuatrimestres`)
  }
  d.duracion = String(esperada)
  return d
}

// POST /enlace/asignaturas y PUT /enlace/asignaturas/:id. ubicacion es el cuatrimestre en que se cursa.
export function validarAsignatura(b = {}, { conPrograma = false } = {}) {
  const d = {
    nombre: texto(b.nombre),
    clave: texto(b.clave),
    descripcion: opcional(b.descripcion),
    horas_totales: b.horas_totales == null || b.horas_totales === '' ? null : validarEntero(b.horas_totales, 'Horas totales', { min: 0, max: 5000 }),
    ubicacion: textoONumero(b.ubicacion),
    optativa: b.optativa === undefined ? false : validarBooleanoOpcional(b.optativa, 'Optativa'),
    ambito_evaluacion: texto(b.ambito_evaluacion).toUpperCase(),
    evidencia: opcional(b.evidencia)?.toUpperCase() ?? null,
    ...(conPrograma ? { id_cat_programa_educativo: validarId(b.id_cat_programa_educativo, 'Programa educativo') } : {}),
  }
  if (!d.nombre || !d.clave) throw new HttpError(400, 'Nombre y clave son obligatorios')
  if (!AMBITOS_EVALUACION.includes(d.ambito_evaluacion)) {
    throw new HttpError(400, 'Indica quién evalúa la asignatura: IE (Institución Educativa) o UE (Unidad Económica)')
  }
  if (d.evidencia && !EVIDENCIAS.includes(d.evidencia)) {
    throw new HttpError(400, 'Evidencia inválida: portafolio de evidencias (PORTAFOLIO_EVIDENCIAS) o reporte técnico (REPORTE_TECNICO)')
  }
  validarLargos([['El nombre', d.nombre, 200], ['La clave', d.clave, 50], ['La ubicación', d.ubicacion, 100], ['La descripción', d.descripcion, 5000]])
  return d
}

// El reporte técnico solo se permite en el cuatrimestre 11 (versión 2020) o 10 (versión 2024)
export function validarEvidenciaPorPlan(d, version) {
  if (d.evidencia !== 'REPORTE_TECNICO') return
  const permitido = CUATRIMESTRE_REPORTE_TECNICO[version]
  if (Number(d.ubicacion) !== permitido) {
    throw new HttpError(400, `El reporte técnico solo aplica a asignaturas del cuatrimestre ${permitido} en la versión ${version}`)
  }
}
