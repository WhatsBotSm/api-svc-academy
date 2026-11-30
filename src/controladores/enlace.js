import { asyncH } from '../funciones/utilerias/asynch.js'
import * as alumnos from '../servicios/alumnos.js'
import * as dashboards from '../servicios/dashboards.js'
import * as empresas from '../servicios/empresas.js'
import * as solicitudes from '../servicios/solicitudes.js'

export const dashboard = asyncH(async (_req, res) => res.json(await dashboards.enlace()))

// Alumnos (perfil académico)
export const listarAlumnos = asyncH(async (_req, res) => res.json(await alumnos.listarPerfiles()))
export const crearAlumno = asyncH(async (req, res) =>
  res.status(201).json(await alumnos.crearPerfilDe(req.body, res.locals.idTrackingReq)))
export const alumnosSinAsignar = asyncH(async (_req, res) => res.json(await alumnos.listarSinAsignar(res.locals.idTrackingReq)))

// Solicitudes de interés
export const listarSolicitudes = asyncH(async (req, res) =>
  res.json(await solicitudes.listarParaEnlace(req.query, res.locals.idTrackingReq)))
export const cambiarEstatusSolicitud = asyncH(async (req, res) =>
  res.json(await solicitudes.cambiarEstatus(req.params.id, req.body)))

// Unidades económicas e iniciativas
export const listarEmpresas = asyncH(async (_req, res) => res.json(await empresas.listarEmpresas()))
export const crearEmpresa = asyncH(async (req, res) => res.status(201).json(await empresas.crearEmpresa(req.body)))
export const actualizarEmpresa = asyncH(async (req, res) => res.json(await empresas.actualizarEmpresa(req.params.id, req.body)))
export const crearIniciativa = asyncH(async (req, res) =>
  res.status(201).json(await empresas.crearIniciativa(req.params.id, req.body)))
export const actualizarIniciativa = asyncH(async (req, res) =>
  res.json(await empresas.actualizarIniciativa(req.params.id, req.body)))
export const eliminarIniciativa = asyncH(async (req, res) => res.json(await empresas.eliminarIniciativa(req.params.id)))
