import { HttpError } from '../utilerias/httpError.js'
import { opcional, validarLargos } from './comunes.js'

// Evaluaciones de ingreso que registra el Enlace dual (migración 003), en el orden en que se muestran.
export const TIPOS_EVALUACION_INGRESO = [
  { tipo: 'PSICOMETRICO', nombre: 'Examen psicométrico' },
  { tipo: 'INGLES', nombre: 'Examen diagnóstico de lengua inglesa' },
  { tipo: 'ENTREVISTA', nombre: 'Entrevista' },
  { tipo: 'RAZONAMIENTO_LOGICO_MATEMATICO', nombre: 'Examen diagnóstico de razonamiento lógico-matemático' },
  { tipo: 'RECURSOS_INFORMATICOS', nombre: 'Examen de manejo de recursos informáticos' },
]

export function validarTipoEvaluacion(valor) {
  if (!TIPOS_EVALUACION_INGRESO.some((t) => t.tipo === valor)) throw new HttpError(400, 'Tipo de evaluación inválido')
  return valor
}

// PUT /enlace/alumnos/:id/evaluaciones-ingreso/:tipo. `codigo` es un nivel de la escala (AU, DE… o E, A…).
export function validarEvaluacionIngreso(b = {}) {
  const codigo = typeof b.codigo === 'string' ? b.codigo.trim().toUpperCase() : ''
  if (!codigo) throw new HttpError(400, 'Selecciona la calificación')
  const d = { codigo, observaciones: opcional(b.observaciones) }
  validarLargos([['Las observaciones', d.observaciones, 2000]])
  return d
}
