import { asyncH } from '../funciones/utilerias/asynch.js'
import * as asignaciones from '../servicios/asignaciones.js'
import * as formatos from '../servicios/formatos.js'

// Rutas compartidas por los cuatro roles; cada servicio verifica la relación con la asignación.
export const misAsignaciones = asyncH(async (req, res) => res.json(await asignaciones.misAsignaciones(req.user, res.locals.idTrackingReq)))
export const detalleAsignacion = asyncH(async (req, res) =>
  res.json(await asignaciones.detalle(req.user, req.params.id, res.locals.idTrackingReq)))

export const obtenerFormato = asyncH(async (req, res) => res.json(await formatos.obtener(req.user, req.params.id)))
export const imprimible = asyncH(async (req, res) => res.json(await formatos.imprimible(req.user, req.params.id, res.locals.idTrackingReq)))
export const editarFormato = asyncH(async (req, res) => res.json(await formatos.editar(req.user, req.params.id, req.body)))
export const enviarFormato = asyncH(async (req, res) => res.json(await formatos.enviar(req.user, req.params.id)))
export const revisarFormato = asyncH(async (req, res) => res.json(await formatos.revisar(req.user, req.params.id, req.body)))
export const colaRevision = asyncH(async (req, res) => res.json(await formatos.colaRevision(req.user, req.query, res.locals.idTrackingReq)))
