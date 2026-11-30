import { asyncH } from '../funciones/utilerias/asynch.js'
import * as alumnos from '../servicios/alumnos.js'

export const obtenerPerfil = asyncH(async (req, res) => res.json(await alumnos.obtenerMiPerfil(req.user)))
export const crearPerfil = asyncH(async (req, res) =>
  res.status(201).json(await alumnos.crearMiPerfil(req.user, req.body, res.locals.idTrackingReq)))
