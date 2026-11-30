import { db } from '../configuraciones/baseDatos.js'
import * as empresasDao from '../dao/empresas.js'
import { HttpError } from '../funciones/utilerias/httpError.js'
import { validarId } from '../funciones/validaciones/comunes.js'
import { validarEmpresa, validarIniciativa } from '../funciones/validaciones/empresas.js'

// GET /enlace/empresas: cada empresa con sus iniciativas (misma forma que el boceto)
export async function listarEmpresas() {
  const [empresas, iniciativas] = await Promise.all([empresasDao.listar(), empresasDao.listarIniciativas()])
  return empresas.map((e) => ({ ...e, iniciativas: iniciativas.filter((i) => i.id_empresa === e.id_empresa) }))
}

export const crearEmpresa = (b) => empresasDao.crear(validarEmpresa(b))

export async function actualizarEmpresa(idTexto, b) {
  const id = validarId(idTexto, 'id_empresa')
  const d = validarEmpresa(b)
  return db.tx(async (t) => {
    if (!(await empresasDao.bloquear(id, t))) throw new HttpError(404, 'Unidad económica no encontrada')
    return empresasDao.actualizar(id, d, await empresasDao.contarAsignacionesActivas(id, t), t)
  })
}

export async function crearIniciativa(idEmpresa, b) {
  const id = validarId(idEmpresa, 'id_empresa')
  const d = validarIniciativa(b)
  if (!(await empresasDao.existe(id))) throw new HttpError(404, 'Unidad económica no encontrada')
  return empresasDao.crearIniciativa(id, d)
}

export async function actualizarIniciativa(id, b) {
  const fila = await empresasDao.actualizarIniciativa(validarId(id, 'id_iniciativa_empresa'), validarIniciativa(b))
  if (!fila) throw new HttpError(404, 'Iniciativa no encontrada')
  return fila
}

export async function eliminarIniciativa(idTexto) {
  const id = validarId(idTexto, 'id_iniciativa_empresa')
  if (await empresasDao.eliminarIniciativaSinUso(id)) return { ok: true }
  if (await empresasDao.existeIniciativa(id)) throw new HttpError(409, 'La iniciativa tiene asignaciones y no puede eliminarse')
  throw new HttpError(404, 'Iniciativa no encontrada')
}
