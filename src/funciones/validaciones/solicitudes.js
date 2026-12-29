import { HttpError } from '../utilerias/httpError.js'
import { opcional, validarId, validarLargos } from './comunes.js'

export const ESTATUS_SOLICITUD = ['PENDIENTE', 'EN_PROCESO', 'ACEPTADA', 'RECHAZADA', 'CANCELADA']

// POST /alumno/solicitudes
export function validarSolicitud(b = {}) {
  const d = {
    id_empresa: validarId(b.id_empresa, 'Unidad económica'),
    id_iniciativa_empresa: b.id_iniciativa_empresa == null || b.id_iniciativa_empresa === ''
      ? null
      : validarId(b.id_iniciativa_empresa, 'Iniciativa'),
    notas: opcional(b.notas),
  }
  validarLargos([['Las notas', d.notas, 2000]])
  return d
}

// Resultado de la entrevista con la unidad económica: { acepta, respuesta }. Al cancelar hay que explicar por qué.
export function validarRespuesta(b = {}) {
  if (typeof b.acepta !== 'boolean') throw new HttpError(400, 'Indica si la unidad económica acepta al alumno')
  const d = { acepta: b.acepta, respuesta: opcional(b.respuesta) }
  if (!d.acepta && !d.respuesta) throw new HttpError(400, 'Explica por qué no se acepta al alumno')
  validarLargos([['La explicación', d.respuesta, 2000]])
  return d
}

// PUT /enlace/solicitudes/:id y filtro ?estatus= de GET /enlace/solicitudes
export function validarEstatusSolicitud(valor, { opcionalVacio = false } = {}) {
  if (opcionalVacio && (valor === undefined || valor === '')) return null
  if (!ESTATUS_SOLICITUD.includes(valor)) throw new HttpError(400, 'Estatus inválido')
  return valor
}
