import { asyncH } from '../funciones/utilerias/asynch.js'
import * as catalogos from '../servicios/catalogos.js'
import * as competencias from '../servicios/competencias.js'

export const programas = asyncH(async (_req, res) => res.json(await catalogos.listarProgramas()))

// Enlace: programas educativos y asignaturas
export const listarProgramas = asyncH(async (_req, res) => res.json(await catalogos.listarProgramasEnlace()))
export const crearPrograma = asyncH(async (req, res) => res.status(201).json(await catalogos.crearPrograma(req.body)))
export const actualizarPrograma = asyncH(async (req, res) => res.json(await catalogos.actualizarPrograma(req.params.id, req.body)))
export const listarAsignaturas = asyncH(async (req, res) => res.json(await catalogos.listarAsignaturas(req.query)))
export const crearAsignatura = asyncH(async (req, res) => res.status(201).json(await catalogos.crearAsignatura(req.body)))
export const actualizarAsignatura = asyncH(async (req, res) => res.json(await catalogos.actualizarAsignatura(req.params.id, req.body)))

// Enlace: competencias y planeación
export const listarCompetencias = asyncH(async (req, res) => res.json(await competencias.listar(req.query)))
export const crearCompetencia = asyncH(async (req, res) => res.status(201).json(await competencias.crear(req.body)))
export const actualizarCompetencia = asyncH(async (req, res) => res.json(await competencias.actualizar(req.params.id, req.body)))
export const eliminarCompetencia = asyncH(async (req, res) => res.json(await competencias.eliminar(req.params.id)))
export const listarTemas = asyncH(async (req, res) => res.json(await competencias.listarTemas(req.query)))
export const crearTema = asyncH(async (req, res) => res.status(201).json(await competencias.crearTema(req.body)))
export const actualizarTema = asyncH(async (req, res) => res.json(await competencias.actualizarTema(req.params.id, req.body)))
export const eliminarTema = asyncH(async (req, res) => res.json(await competencias.eliminarTema(req.params.id)))
