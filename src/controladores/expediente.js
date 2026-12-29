import { asyncH } from '../funciones/utilerias/asynch.js'
import * as actividades from '../servicios/actividades.js'
import * as asignaciones from '../servicios/asignaciones.js'
import * as evaluacion from '../servicios/evaluacion.js'
import * as formatos from '../servicios/formatos.js'

// Rutas compartidas por los cuatro roles; cada servicio verifica la relación con la asignación.
export const misAsignaciones = asyncH(async (req, res) => res.json(await asignaciones.misAsignaciones(req.user, res.locals.idTrackingReq)))
export const detalleAsignacion = asyncH(async (req, res) =>
  res.json(await asignaciones.detalle(req.user, req.params.id, res.locals.idTrackingReq)))

export const actualizarProyecto = asyncH(async (req, res) => res.json(await asignaciones.actualizarProyecto(req.user, req.params.id, req.body)))

export const obtenerFormato = asyncH(async (req, res) => res.json(await formatos.obtener(req.user, req.params.id)))
export const imprimible = asyncH(async (req, res) => res.json(await formatos.imprimible(req.user, req.params.id, res.locals.idTrackingReq)))
export const editarFormato = asyncH(async (req, res) => res.json(await formatos.editar(req.user, req.params.id, req.body)))
export const enviarFormato = asyncH(async (req, res) => res.json(await formatos.enviar(req.user, req.params.id)))
export const revisarFormato = asyncH(async (req, res) => res.json(await formatos.revisar(req.user, req.params.id, req.body)))
export const colaRevision = asyncH(async (req, res) => res.json(await formatos.colaRevision(req.user, req.query, res.locals.idTrackingReq)))

// Actividades (formato Ñ) y puestos (formato M) del alumno
export const listarActividades = asyncH(async (req, res) => res.json(await actividades.listar(req.user, req.params.id, req.query)))
export const crearActividad = asyncH(async (req, res) => res.status(201).json(await actividades.crear(req.user, req.params.id, req.body)))
export const actualizarActividad = asyncH(async (req, res) => res.json(await actividades.actualizar(req.user, req.params.id, req.body)))
export const eliminarActividad = asyncH(async (req, res) => res.json(await actividades.eliminar(req.user, req.params.id)))
export const crearPuesto = asyncH(async (req, res) => res.status(201).json(await actividades.crearPuesto(req.user, req.params.id, req.body)))
export const actualizarPuesto = asyncH(async (req, res) => res.json(await actividades.actualizarPuesto(req.user, req.params.id, req.body)))
export const eliminarPuesto = asyncH(async (req, res) => res.json(await actividades.eliminarPuesto(req.user, req.params.id)))

// Evaluación del Mentor de UE y cierre del formato O
export const evaluacionDeParcial = asyncH(async (req, res) => res.json(await evaluacion.evaluacionDeParcial(req.user, req.params.id, req.params.parcial)))
export const calificarActividad = asyncH(async (req, res) => res.json(await evaluacion.calificar(req.user, req.params.id, req.body)))
export const retroalimentar = asyncH(async (req, res) => res.json(await evaluacion.retroalimentar(req.user, req.params.id, req.body)))
export const cerrarParcial = asyncH(async (req, res) => res.json(await evaluacion.cerrarParcial(req.user, req.params.id)))
export const datosCierreO = asyncH(async (req, res) => res.json(await evaluacion.datosCierreO(req.user, req.params.id)))
export const guardarCierreO = asyncH(async (req, res) => res.json(await evaluacion.guardarCierreO(req.user, req.params.id, req.body)))
