import { HttpError } from '../utilerias/httpError.js'
import { texto } from './comunes.js'

export const ESTATUS_FORMATO = ['BORRADOR', 'EN_REVISION', 'ACEPTADO', 'RECHAZADO']
const MAX_CONTENIDO = 64 * 1024 // bytes de JSON por formato
const MAX_OBSERVACIONES = 5000

// Lo que captura el Mentor de UE en el cierre del formato O; el alumno no puede sobrescribirlo.
export const CLAVES_DEL_MENTOR_EN_O = ['calificaciones', 'retroalimentacion_final']

// PUT /formatos/:id: un objeto JSON (no lista ni valor suelto) de tamaño razonable
export function validarContenido(contenido) {
  if (typeof contenido !== 'object' || contenido === null || Array.isArray(contenido)) {
    throw new HttpError(400, 'Contenido inválido')
  }
  if (Buffer.byteLength(JSON.stringify(contenido)) > MAX_CONTENIDO) throw new HttpError(400, 'El contenido del formato es demasiado grande')
  return contenido
}

// PUT /formatos/:id/revisar
export function validarRevision(b = {}) {
  const decision = b.decision
  const observaciones = texto(b.observaciones) || null
  if (!['ACEPTADO', 'RECHAZADO'].includes(decision)) throw new HttpError(400, 'Decisión inválida')
  if (decision === 'RECHAZADO' && !observaciones) throw new HttpError(400, 'Indica las observaciones para el alumno')
  if (observaciones && observaciones.length > MAX_OBSERVACIONES) throw new HttpError(400, 'Las observaciones son demasiado largas')
  return { decision, observaciones }
}

// GET /revision?estatus= (por omisión, los que esperan revisión)
export function validarEstatusFormato(valor) {
  if (valor === undefined || valor === '') return 'EN_REVISION'
  if (!ESTATUS_FORMATO.includes(valor)) throw new HttpError(400, 'Estatus inválido')
  return valor
}
