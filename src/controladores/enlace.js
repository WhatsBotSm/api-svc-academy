import { asyncH } from '../funciones/utilerias/asynch.js'
import * as alumnos from '../servicios/alumnos.js'

// Alumnos (perfil académico)
export const listarAlumnos = asyncH(async (_req, res) => res.json(await alumnos.listarPerfiles()))
export const crearAlumno = asyncH(async (req, res) =>
  res.status(201).json(await alumnos.crearPerfilDe(req.body, res.locals.idTrackingReq)))

