import { asyncH } from '../funciones/utilerias/asynch.js'
import * as alumnos from '../servicios/alumnos.js'
import * as asignaciones from '../servicios/asignaciones.js'
import * as dashboards from '../servicios/dashboards.js'
import * as empresas from '../servicios/empresas.js'
import * as evaluacionesIngreso from '../servicios/evaluacionesIngreso.js'
import * as solicitudes from '../servicios/solicitudes.js'

export const dashboard = asyncH(async (_req, res) => res.json(await dashboards.enlace()))

// Asignaciones
export const listarAsignaciones = asyncH(async (req, res) =>
  res.json(await asignaciones.listarParaEnlace(req.user, req.query, res.locals.idTrackingReq)))
export const crearAsignacion = asyncH(async (req, res) =>
  res.status(201).json(await asignaciones.crearAsignacion(req.user, req.body, res.locals.idTrackingReq)))
export const cambiarMentores = asyncH(async (req, res) =>
  res.json(await asignaciones.cambiarMentores(req.user, req.params.id, req.body, res.locals.idTrackingReq)))
export const cambiarEstatusAsignacion = asyncH(async (req, res) =>
  res.json(await asignaciones.cambiarEstatus(req.user, req.params.id, req.body)))
export const bitacoraAsignacion = asyncH(async (req, res) => res.json(await asignaciones.bitacora(req.params.id)))

// Alumnos (perfil académico)
export const listarAlumnos = asyncH(async (_req, res) => res.json(await alumnos.listarPerfiles()))
export const crearAlumno = asyncH(async (req, res) =>
  res.status(201).json(await alumnos.crearPerfilDe(req.body, res.locals.idTrackingReq)))
export const alumnosSinAsignar = asyncH(async (_req, res) => res.json(await alumnos.listarSinAsignar(res.locals.idTrackingReq)))
export const cambiarProgramaAlumno = asyncH(async (req, res) =>
  res.json(await alumnos.cambiarProgramaPorEnlace(req.params.id, req.body, req.user)))
export const cambiosProgramaAlumno = asyncH(async (req, res) => res.json(await alumnos.cambiosProgramaDe(req.params.id)))

// Solicitudes de interés
export const listarSolicitudes = asyncH(async (req, res) =>
  res.json(await solicitudes.listarParaEnlace(req.query, res.locals.idTrackingReq)))
export const cambiarEstatusSolicitud = asyncH(async (req, res) =>
  res.json(await solicitudes.cambiarEstatus(req.params.id, req.body)))
export const detalleSolicitud = asyncH(async (req, res) =>
  res.json(await evaluacionesIngreso.detalleSolicitud(req.params.id, res.locals.idTrackingReq)))

// Evaluaciones de ingreso del alumno
export const registrarEvaluacionIngreso = asyncH(async (req, res) =>
  res.json(await evaluacionesIngreso.registrar(req.params.id, req.params.tipo, req.body, req.user)))
export const quitarEvaluacionIngreso = asyncH(async (req, res) =>
  res.json(await evaluacionesIngreso.quitar(req.params.id, req.params.tipo)))

// Unidades económicas e iniciativas
export const listarEmpresas = asyncH(async (_req, res) => res.json(await empresas.listarEmpresas()))
export const crearEmpresa = asyncH(async (req, res) => res.status(201).json(await empresas.crearEmpresa(req.body)))
export const actualizarEmpresa = asyncH(async (req, res) => res.json(await empresas.actualizarEmpresa(req.params.id, req.body)))
export const crearIniciativa = asyncH(async (req, res) =>
  res.status(201).json(await empresas.crearIniciativa(req.params.id, req.body)))
export const actualizarIniciativa = asyncH(async (req, res) =>
  res.json(await empresas.actualizarIniciativa(req.params.id, req.body)))
export const eliminarIniciativa = asyncH(async (req, res) => res.json(await empresas.eliminarIniciativa(req.params.id)))
