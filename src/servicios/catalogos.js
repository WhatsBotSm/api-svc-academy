import * as asignaturasDao from '../dao/asignaturas.js'
import * as programasDao from '../dao/programas.js'
import { HttpError } from '../funciones/utilerias/httpError.js'
import { validarId } from '../funciones/validaciones/comunes.js'
import { validarAsignatura, validarPrograma } from '../funciones/validaciones/catalogos.js'

// GET /auth/programas (público: lo usa el formulario de registro)
export const listarProgramas = () => programasDao.listarActivos()

// Programas educativos (Enlace)
export const listarProgramasEnlace = () => programasDao.listarTodos()
export const crearPrograma = (b) => programasDao.crear(validarPrograma(b))
export async function actualizarPrograma(id, b) {
  const fila = await programasDao.actualizar(validarId(id, 'id_cat_programa_educativo'), validarPrograma(b))
  if (!fila) throw new HttpError(404, 'Programa no encontrado')
  return fila
}

// Asignaturas (Enlace)
export function listarAsignaturas(query = {}) {
  const programa = query.programa ? validarId(query.programa, 'programa') : null
  return asignaturasDao.listar(programa)
}
export async function crearAsignatura(b) {
  const d = validarAsignatura(b, { conPrograma: true })
  if (!(await programasDao.buscarActivo(d.id_cat_programa_educativo))) throw new HttpError(400, 'Programa educativo inválido o inactivo')
  return asignaturasDao.crear(d)
}
export async function actualizarAsignatura(id, b) {
  const fila = await asignaturasDao.actualizar(validarId(id, 'id_asignatura'), validarAsignatura(b))
  if (!fila) throw new HttpError(404, 'Asignatura no encontrada')
  return fila
}
