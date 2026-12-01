import { HttpError } from '../funciones/utilerias/httpError.js'

// La BD no está disponible: no es culpa de quien llama, se responde 503 para que reintente.
// El mensaje del timeout cambia según la versión de pg-pool, por eso se aceptan los dos.
const CODIGOS_SIN_BD = new Set(['ETIMEDOUT', 'ECONNREFUSED', 'ENOTFOUND'])
const MENSAJE_TIMEOUT = /timeout exceeded when trying to connect|connection terminated due to connection timeout/i
const esBdNoDisponible = (err) => CODIGOS_SIN_BD.has(err.code) || MENSAJE_TIMEOUT.test(err.message ?? '')

export const noEncontrado = (_req, _res, next) => next(new HttpError(404, 'Ruta no encontrada'))

// eslint-disable-next-line no-unused-vars
export const manejadorErrores = (err, _req, res, _next) => {
    if (err.status) return res.status(err.status).json({ error: err.message })
    if (err.code === '23505') return res.status(409).json({ error: 'Ya existe un registro con esos datos (duplicado)' })
    if (err.code === '23503') return res.status(409).json({ error: 'El registro está relacionado con otros datos' })
    if (err.code === '23514' || err.code === '22P02') return res.status(400).json({ error: 'Datos inválidos' })
    if (esBdNoDisponible(err)) {
        console.error(res.locals.idTrackingReq, 'BD no disponible:', err.code ?? err.message)
        return res.status(503).json({ error: 'Servicio no disponible, intenta de nuevo en unos momentos', requestId: res.locals.idTrackingReq })
    }
    console.error(res.locals.idTrackingReq, err)
    res.status(500).json({ error: 'Error interno del servidor', requestId: res.locals.idTrackingReq })
}