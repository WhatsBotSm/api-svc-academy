import { db } from '../configuraciones/baseDatos.js'
import * as empresasDao from '../dao/empresas.js'
import { HttpError } from '../funciones/utilerias/httpError.js'
import { validarId } from '../funciones/validaciones/comunes.js'
import { validarAltaEmpresa, validarContactos, validarEmpresa, validarEstatusEmpresa, validarIniciativa } from '../funciones/validaciones/empresas.js'

// Reparto de responsabilidades: el Enlace consulta las unidades económicas, las da de alta (razón social,
// para poder vincular a su Mentor de UE) y las activa o desactiva. La información de la empresa y sus
// iniciativas (proyectos) solo las crea y modifica la propia Unidad Económica (rol MENTOR_UE).

// GET /enlace/empresas: cada empresa con sus iniciativas (misma forma que el boceto)
export async function listarEmpresas() {
  const [empresas, iniciativas] = await Promise.all([empresasDao.listar(), empresasDao.listarIniciativas()])
  return empresas.map((e) => ({ ...e, iniciativas: iniciativas.filter((i) => i.id_empresa === e.id_empresa) }))
}

// POST /enlace/empresas
export const crearEmpresa = (b) => empresasDao.crear(validarAltaEmpresa(b))

// PUT /enlace/empresas/:id/estatus
export async function cambiarEstatusEmpresa(idTexto, b) {
  const fila = await empresasDao.cambiarActivo(validarId(idTexto, 'id_empresa'), validarEstatusEmpresa(b))
  if (!fila) throw new HttpError(404, 'Unidad económica no encontrada')
  return fila
}

// ---------------- Unidad Económica (Mentor de UE): solo su propia empresa ----------------
export function empresaDe(user) {
  if (!user.id_empresa) throw new HttpError(409, 'Tu cuenta no está vinculada a una unidad económica; acude con el Enlace de Educación Dual')
  return user.id_empresa
}

// GET /mentor-ue/empresa
export async function miEmpresa(user) {
  const id = empresaDe(user)
  const [empresa, iniciativas] = await Promise.all([empresasDao.buscar(id), empresasDao.iniciativasDe(id)])
  if (!empresa) throw new HttpError(404, 'Unidad económica no encontrada')
  return { ...empresa, iniciativas }
}

// PUT /mentor-ue/empresa
export async function actualizarMiEmpresa(user, b) {
  const id = empresaDe(user)
  const d = validarEmpresa(b)
  await db.tx(async (t) => {
    if (!(await empresasDao.bloquear(id, t))) throw new HttpError(404, 'Unidad económica no encontrada')
    await empresasDao.actualizar(id, d, await empresasDao.contarAsignacionesActivas(id, t), t)
  })
  return miEmpresa(user)
}

// GET /mentor-ue/contactos: mentor académico y responsable de su unidad económica (null si no se han capturado)
export async function misContactos(user) {
  const filas = await empresasDao.contactosDe(empresaDe(user))
  const de = (tipo) => {
    const fila = filas.find((f) => f.tipo === tipo)
    if (!fila) return null
    const { tipo: _tipo, ...contacto } = fila
    return contacto
  }
  return { mentor_academico: de('MENTOR_ACADEMICO'), responsable: de('RESPONSABLE') }
}

// PUT /mentor-ue/contactos
export async function actualizarMisContactos(user, b) {
  const id = empresaDe(user)
  const contactos = validarContactos(b)
  await db.tx(async (t) => {
    if (!(await empresasDao.bloquear(id, t))) throw new HttpError(404, 'Unidad económica no encontrada')
    for (const [tipo, c] of Object.entries(contactos)) {
      if (c) await empresasDao.guardarContacto(id, tipo, c, t)
      else await empresasDao.borrarContacto(id, tipo, t)
    }
  })
  return misContactos(user)
}

// POST /mentor-ue/iniciativas
export async function crearMiIniciativa(user, b) {
  const id = empresaDe(user)
  const d = validarIniciativa(b)
  if (!(await empresasDao.existe(id))) throw new HttpError(404, 'Unidad económica no encontrada')
  return empresasDao.crearIniciativa(id, d)
}

// PUT /mentor-ue/iniciativas/:id
export async function actualizarMiIniciativa(user, idTexto, b) {
  const fila = await empresasDao.actualizarIniciativa(validarId(idTexto, 'id_iniciativa_empresa'), empresaDe(user), validarIniciativa(b))
  if (!fila) throw new HttpError(404, 'Iniciativa no encontrada')
  return fila
}

// DELETE /mentor-ue/iniciativas/:id
export async function eliminarMiIniciativa(user, idTexto) {
  const id = validarId(idTexto, 'id_iniciativa_empresa')
  const idEmpresa = empresaDe(user)
  if (await empresasDao.eliminarIniciativaSinUso(id, idEmpresa)) return { ok: true }
  if (await empresasDao.existeIniciativa(id, idEmpresa)) throw new HttpError(409, 'La iniciativa tiene asignaciones y no puede eliminarse')
  throw new HttpError(404, 'Iniciativa no encontrada')
}
