import { asyncH } from '../funciones/utilerias/asynch.js'
import * as catalogos from '../servicios/catalogos.js'

export const programas = asyncH(async (_req, res) => res.json(await catalogos.listarProgramas()))

// Enlace: programas educativos y asignaturas
export const listarProgramas = asyncH(async (_req, res) => res.json(await catalogos.listarProgramasEnlace()))
export const crearPrograma = asyncH(async (req, res) => res.status(201).json(await catalogos.crearPrograma(req.body)))
export const actualizarPrograma = asyncH(async (req, res) => res.json(await catalogos.actualizarPrograma(req.params.id, req.body)))
export const listarAsignaturas = asyncH(async (req, res) => res.json(await catalogos.listarAsignaturas(req.query)))
export const crearAsignatura = asyncH(async (req, res) => res.status(201).json(await catalogos.crearAsignatura(req.body)))
export const actualizarAsignatura = asyncH(async (req, res) => res.json(await catalogos.actualizarAsignatura(req.params.id, req.body)))
