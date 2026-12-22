import { asyncH } from '../funciones/utilerias/asynch.js'
import * as empresas from '../servicios/empresas.js'

// Unidad Económica (rol MENTOR_UE): su propia empresa y sus iniciativas
export const miEmpresa = asyncH(async (req, res) => res.json(await empresas.miEmpresa(req.user)))
export const actualizarMiEmpresa = asyncH(async (req, res) => res.json(await empresas.actualizarMiEmpresa(req.user, req.body)))
export const crearIniciativa = asyncH(async (req, res) => res.status(201).json(await empresas.crearMiIniciativa(req.user, req.body)))
export const actualizarIniciativa = asyncH(async (req, res) =>
  res.json(await empresas.actualizarMiIniciativa(req.user, req.params.id, req.body)))
export const eliminarIniciativa = asyncH(async (req, res) => res.json(await empresas.eliminarMiIniciativa(req.user, req.params.id)))
