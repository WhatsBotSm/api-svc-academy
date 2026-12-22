import { HttpError } from '../utilerias/httpError.js'

export const texto = (v) => (typeof v === 'string' ? v.trim() : '')
export const opcional = (v) => texto(v) || null

export function validarId(valor, nombre = 'id') {
  const n = typeof valor === 'string' && /^\d+$/.test(valor) ? Number(valor) : valor
  if (!Number.isSafeInteger(n) || n <= 0) throw new HttpError(400, `${nombre} inválido`)
  return n
}

// Entero dentro de [min, max]. Acepta número o texto numérico (lo que manda un <input type="number">).
export function validarEntero(valor, nombre, { min = 0, max = Number.MAX_SAFE_INTEGER } = {}) {
  const n = typeof valor === 'string' && /^-?\d+$/.test(valor.trim()) ? Number(valor) : valor
  if (!Number.isSafeInteger(n) || n < min || n > max) throw new HttpError(400, `${nombre} inválido`)
  return n
}

export function validarLargos(campos) {
  for (const [nombre, valor, max] of campos) {
    if (valor && valor.length > max) throw new HttpError(400, `${nombre} es demasiado largo`)
  }
}

export function validarBooleanoOpcional(valor, nombre) {
  if (valor === undefined || valor === null) return null
  if (typeof valor !== 'boolean') throw new HttpError(400, `${nombre} inválido`)
  return valor
}
