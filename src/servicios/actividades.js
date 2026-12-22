import { db } from '../configuraciones/baseDatos.js'
import * as actividadesDao from '../dao/actividades.js'
import * as expedienteDao from '../dao/expediente.js'
import { HttpError } from '../funciones/utilerias/httpError.js'
import { validarEntero, validarId } from '../funciones/validaciones/comunes.js'
import { validarActividad, validarPuesto } from '../funciones/validaciones/actividades.js'
import { asignacionVisible } from './asignaciones.js'

// Mismas reglas que la edición de formatos: el alumno modifica mientras el formato (Ñ del parcial o M) está en
// borrador o rechazado, no evaluado, y con la asignación ACTIVA.
function exigirEditable(rel, asignacion, que) {
  if (asignacion.estatus !== 'ACTIVA') throw new HttpError(409, 'La asignación ya no está activa; no se puede modificar')
  if (!rel || !['BORRADOR', 'RECHAZADO'].includes(rel.estatus) || rel.estatus_evaluacion === 'EVALUADO') {
    throw new HttpError(409, `El ${que} ya fue enviado o evaluado; no se puede modificar`)
  }
}

async function exigirCombinacion(asignacion, d, t) {
  const ok = await actividadesDao.combinacionValida(asignacion.id_asignacion, asignacion.id_cat_programa_educativo, d.id_cat_competencia, d.id_asignatura, t)
  if (!ok) throw new HttpError(400, 'La asignatura no corresponde a la competencia o a las materias de tu estancia')
}

// GET /asignaciones/:id/actividades?parcial=
export async function listar(user, idTexto, query = {}) {
  const id = validarId(idTexto, 'id_asignacion')
  await asignacionVisible(user, id)
  const parcial = query.parcial ? validarEntero(query.parcial, 'Parcial', { min: 1, max: 3 }) : null
  return expedienteDao.actividadesDe(id, parcial)
}

// POST /asignaciones/:id/actividades (alumno)
export async function crear(user, idTexto, body) {
  const id = validarId(idTexto, 'id_asignacion')
  const d = validarActividad(body)
  return db.tx(async (t) => {
    const a = await asignacionVisible(user, id, t)
    exigirEditable(await actividadesDao.bloquearFormato(id, 'N', d.parcial, t), a, `reporte del parcial ${d.parcial}`)
    await exigirCombinacion(a, d, t)
    const act = await actividadesDao.crear(d, id, t)
    await actividadesDao.registrarBitacora(user.id_cat_user, 'ACTIVIDAD_CREADA', `Parcial ${d.parcial}: ${d.descripcion_actividad.slice(0, 200)}`, act.id_actividades, t)
    return act
  })
}

async function actividadEditable(user, idTexto, t) {
  const act = await actividadesDao.buscar(validarId(idTexto, 'id_actividades'), t)
  if (!act) throw new HttpError(404, 'Actividad no encontrada')
  const a = await asignacionVisible(user, act.id_asignacion, t)
  exigirEditable(await actividadesDao.bloquearFormato(act.id_asignacion, 'N', act.parcial, t), a, `reporte del parcial ${act.parcial}`)
  return { act, a }
}

// PUT /actividades/:id (alumno). El parcial no cambia; la calificación se borra.
export async function actualizar(user, idTexto, body) {
  const d = validarActividad(body, { conParcial: false })
  return db.tx(async (t) => {
    const { act, a } = await actividadEditable(user, idTexto, t)
    await exigirCombinacion(a, d, t)
    const fila = await actividadesDao.actualizar(act.id_actividades, d, t)
    await actividadesDao.registrarBitacora(user.id_cat_user, 'ACTIVIDAD_EDITADA', `Parcial ${act.parcial}`, act.id_actividades, t)
    return fila
  })
}

// DELETE /actividades/:id (alumno)
export async function eliminar(user, idTexto) {
  return db.tx(async (t) => {
    const { act } = await actividadEditable(user, idTexto, t)
    await actividadesDao.eliminar(act.id_actividades, t)
    await actividadesDao.registrarBitacora(user.id_cat_user, 'ACTIVIDAD_ELIMINADA',
      `Actividad ${act.id_actividades} (parcial ${act.parcial}): ${act.descripcion_actividad.slice(0, 200)}`, null, t)
    return { ok: true }
  })
}

// ---- Puestos de aprendizaje (formato M). Nuevo respecto al boceto: solo con el M editable. ----

export async function crearPuesto(user, idTexto, body) {
  const id = validarId(idTexto, 'id_asignacion')
  const d = validarPuesto(body)
  return db.tx(async (t) => {
    const a = await asignacionVisible(user, id, t)
    exigirEditable(await actividadesDao.bloquearFormato(id, 'M', 0, t), a, 'formato M')
    return actividadesDao.crearPuesto({ ...d, cuatrimestre: d.cuatrimestre ?? a.cuatrimestre }, id, t)
  })
}

async function puestoEditable(user, idTexto, t) {
  const p = await actividadesDao.buscarPuesto(validarId(idTexto, 'id_puesto'), t)
  if (!p) throw new HttpError(404, 'Puesto no encontrado')
  const a = await asignacionVisible(user, p.id_asignacion, t)
  exigirEditable(await actividadesDao.bloquearFormato(p.id_asignacion, 'M', 0, t), a, 'formato M')
  return p
}

export async function actualizarPuesto(user, idTexto, body) {
  const d = validarPuesto(body)
  return db.tx(async (t) => actividadesDao.actualizarPuesto((await puestoEditable(user, idTexto, t)).id_puesto, d, t))
}

export async function eliminarPuesto(user, idTexto) {
  return db.tx(async (t) => {
    await actividadesDao.eliminarPuesto((await puestoEditable(user, idTexto, t)).id_puesto, t)
    return { ok: true }
  })
}
