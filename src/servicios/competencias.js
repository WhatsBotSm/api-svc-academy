import { db } from '../configuraciones/baseDatos.js'
import * as asignaturasDao from '../dao/asignaturas.js'
import * as competenciasDao from '../dao/competencias.js'
import * as planeacionDao from '../dao/planeacion.js'
import { HttpError } from '../funciones/utilerias/httpError.js'
import { validarId } from '../funciones/validaciones/comunes.js'
import { validarCompetencia, validarTema } from '../funciones/validaciones/competencias.js'

// ---- Catálogo central de competencias (propuesta técnica §9.4). Solo lo administra el Enlace. ----

// GET /enlace/competencias?programa= (misma forma que el boceto)
export async function listar(query = {}) {
  const programa = query.programa ? validarId(query.programa, 'programa') : null
  const comps = await competenciasDao.listar(programa)
  const ids = comps.map((c) => c.id_cat_competencia)
  const [rels, uso] = await Promise.all([competenciasDao.asignaturasDe(ids), competenciasDao.actividadesPorCompetencia(ids)])
  return comps.map((c) => ({
    ...c,
    asignaturas: rels.filter((r) => r.id_cat_competencia === c.id_cat_competencia)
      .map(({ id_asignatura, clave, nombre, ambito_evaluacion }) => ({ id_asignatura, clave, nombre, ambito_evaluacion })),
    actividades_registradas: uso.find((u) => u.id_cat_competencia === c.id_cat_competencia)?.n ?? 0,
  }))
}

async function validarAsignaturasDePrograma(ids, idPrograma, t) {
  if ((await asignaturasDao.contarDePrograma(ids, idPrograma, t)) !== ids.length) {
    throw new HttpError(400, 'Las asignaturas deben pertenecer al programa de la competencia')
  }
}

// POST /enlace/competencias
export async function crear(body) {
  const d = validarCompetencia(body, { conPrograma: true })
  return db.tx(async (t) => {
    const prog = await competenciasDao.bloquearPrograma(d.id_cat_programa_educativo, t)
    if (!prog || !prog.activo) throw new HttpError(400, 'Programa educativo inválido o inactivo')
    await validarAsignaturasDePrograma(d.ids_asignaturas, d.id_cat_programa_educativo, t)
    const no = d.no_competencia ?? (await competenciasDao.siguienteNumero(d.id_cat_programa_educativo, t))
    const c = await competenciasDao.crear({ ...d, no_competencia: no }, t)
    await competenciasDao.reemplazarAsignaturas(c.id_cat_competencia, d.ids_asignaturas, t)
    return c
  })
}

// PUT /enlace/competencias/:id. El programa no cambia (las asignaturas se validan contra el guardado, no contra
// el que mande el cliente). No se quita una asignatura que ya tiene actividades de alumnos con esta competencia:
// cambiaría evaluaciones en curso (§9.4: el catálogo no se modifica libremente durante una evaluación).
export async function actualizar(idTexto, body) {
  const id = validarId(idTexto, 'id_cat_competencia')
  const d = validarCompetencia(body)
  return db.tx(async (t) => {
    const actual = await competenciasDao.bloquear(id, t)
    if (!actual) throw new HttpError(404, 'Competencia no encontrada')
    await validarAsignaturasDePrograma(d.ids_asignaturas, actual.id_cat_programa_educativo, t)
    const quitadas = (await competenciasDao.idsAsignaturas(id, t)).filter((a) => !d.ids_asignaturas.includes(a))
    if (quitadas.length && (await competenciasDao.tieneActividades(id, quitadas, t))) {
      throw new HttpError(409, 'No se puede quitar una asignatura que ya tiene actividades de alumnos con esta competencia')
    }
    const c = await competenciasDao.actualizar(id, d, t)
    await competenciasDao.reemplazarAsignaturas(id, d.ids_asignaturas, t)
    return c
  })
}

// DELETE /enlace/competencias/:id: solo si ningún alumno tiene actividades con ella
export async function eliminar(idTexto) {
  const id = validarId(idTexto, 'id_cat_competencia')
  return db.tx(async (t) => {
    if (!(await competenciasDao.bloquear(id, t))) throw new HttpError(404, 'Competencia no encontrada')
    if (await competenciasDao.tieneActividades(id, null, t)) {
      throw new HttpError(409, 'La competencia tiene actividades de alumnos asignados y no puede eliminarse')
    }
    await competenciasDao.eliminar(id, t)
    return { ok: true }
  })
}

// ---- Planeación por asignatura y parcial (§7.1: una sola planeación por asignatura) ----

export function listarTemas(query = {}) {
  const asignatura = query.asignatura ? validarId(query.asignatura, 'asignatura') : null
  return planeacionDao.listar(asignatura)
}

export async function crearTema(body) {
  const d = validarTema(body, { alta: true })
  return db.tx(async (t) => {
    if (!(await planeacionDao.bloquearAsignatura(d.id_asignatura, t))) throw new HttpError(404, 'Asignatura no encontrada')
    return planeacionDao.crear(d, t)
  })
}

export async function actualizarTema(idTexto, body) {
  const fila = await planeacionDao.actualizar(validarId(idTexto, 'id_planeacion_tema'), validarTema(body))
  if (!fila) throw new HttpError(404, 'Tema no encontrado')
  return fila
}

export async function eliminarTema(idTexto) {
  if (!(await planeacionDao.eliminar(validarId(idTexto, 'id_planeacion_tema')))) throw new HttpError(404, 'Tema no encontrado')
  return { ok: true }
}
