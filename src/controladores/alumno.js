import { asyncH } from '../funciones/utilerias/asynch.js'
import * as alumnos from '../servicios/alumnos.js'
import * as dashboards from '../servicios/dashboards.js'
import * as solicitudes from '../servicios/solicitudes.js'

// Perfil académico
export const obtenerPerfil = asyncH(async (req, res) => res.json(await alumnos.obtenerMiPerfil(req.user)))
export const crearPerfil = asyncH(async (req, res) =>
  res.status(201).json(await alumnos.crearMiPerfil(req.user, req.body, res.locals.idTrackingReq)))
export const actualizarPerfil = asyncH(async (req, res) => res.json(await alumnos.actualizarMiPerfil(req.user, req.body)))

// Panel, catálogo y solicitudes de interés
export const dashboard = asyncH(async (req, res) => res.json(await dashboards.alumno(req.user, res.locals.idTrackingReq)))
export const catalogo = asyncH(async (req, res) => res.json(await solicitudes.catalogo(req.user)))
export const listarSolicitudes = asyncH(async (req, res) => res.json(await solicitudes.misSolicitudes(req.user)))
export const crearSolicitud = asyncH(async (req, res) => res.status(201).json(await solicitudes.crear(req.user, req.body)))
export const cancelarSolicitud = asyncH(async (req, res) => res.json(await solicitudes.cancelar(req.user, req.params.id)))
