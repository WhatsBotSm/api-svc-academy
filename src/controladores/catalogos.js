import { asyncH } from '../funciones/utilerias/asynch.js'
import * as catalogos from '../servicios/catalogos.js'

export const programas = asyncH(async (_req, res) => res.json(await catalogos.listarProgramas()))
