import { db } from '../configuraciones/baseDatos.js'
import * as asignacionesDao from '../dao/asignaciones.js'
import * as expedienteDao from '../dao/expediente.js'
import * as formatosDao from '../dao/formatos.js'
import { calificacionesPorParcial, valorDe } from '../funciones/evaluacion/calificaciones.js'
import { HttpError } from '../funciones/utilerias/httpError.js'
import { validarId } from '../funciones/validaciones/comunes.js'
import {
  CLAVES_DEL_MENTOR_EN_O, validarContenido, validarEstatusFormato, validarRevision,
} from '../funciones/validaciones/formatos.js'
import { asignacionVisible, listarAsignaciones } from './asignaciones.js'

const etiqueta = (rel) => `${rel.codigo}${rel.parcial ? ` parcial ${rel.parcial}` : ''}`

// El formato existe y el usuario tiene relación con su asignación (origen: formatoVisible() del boceto)
async function formatoVisible(user, idTexto, { bloquear = false, x } = {}) {
  const id = validarId(idTexto, 'id_rel')
  const rel = bloquear ? await formatosDao.bloquear(id, x) : await formatosDao.buscar(id, x)
  if (!rel) throw new HttpError(404, 'Formato no encontrado')
  const asignacion = await asignacionVisible(user, rel.id_asignacion, x)
  return { rel, asignacion }
}

// El alumno edita mientras el formato está en borrador o rechazado y no ha sido evaluado (Ñ y O se cierran
// con la evaluación del Mentor de UE). Además, la asignación debe seguir ACTIVA (nuevo respecto al boceto).
function exigirEditablePorAlumno(rel, asignacion) {
  if (asignacion.estatus !== 'ACTIVA') throw new HttpError(409, 'La asignación ya no está activa; sus formatos no se pueden modificar')
  const evaluado = (rel.clave === 'N' || rel.clave === 'O') && rel.estatus_evaluacion === 'EVALUADO'
  if (!['BORRADOR', 'RECHAZADO'].includes(rel.estatus) || evaluado) {
    throw new HttpError(409, 'El formato no se puede editar en su estatus actual')
  }
}

// GET /formatos/:id
export async function obtener(user, id) {
  return (await formatoVisible(user, id)).rel
}

// GET /formatos/:id/imprimible: todo lo que la página del formato y su versión impresa necesitan
export async function imprimible(user, id, idTrackingReq) {
  const { rel, asignacion: a } = await formatoVisible(user, id)
  const idA = a.id_asignacion
  const [[resumen], escala, asignaturas, programa, empresa, iniciativa, competencias, actividades, puestos, reportes] = await Promise.all([
    listarAsignaciones(user, { idAsignacion: idA }, idTrackingReq),
    expedienteDao.escalaDe(idA),
    expedienteDao.asignaturasDe(idA),
    expedienteDao.programaDe(a.id_cat_programa_educativo),
    expedienteDao.empresaDe(a.id_empresa),
    a.id_iniciativa_empresa ? expedienteDao.iniciativaDe(a.id_iniciativa_empresa) : null,
    expedienteDao.competenciasDe(idA, a.id_cat_programa_educativo),
    expedienteDao.actividadesDe(idA),
    expedienteDao.puestosDe(idA),
    expedienteDao.reportesDe(idA),
  ])
  return {
    formato: {
      id_rel: rel.id_rel, clave: rel.clave, codigo: rel.codigo, nombre: rel.nombre, parcial: rel.parcial, estatus: rel.estatus,
      estatus_evaluacion: rel.estatus_evaluacion, retroalimentacion: rel.retroalimentacion, observaciones: rel.observaciones,
      contenido: rel.contenido,
    },
    asignacion: resumen,
    programa, empresa, iniciativa, asignaturas, puestos, escala, competencias, reportes,
    actividades: actividades.map((x) => ({ ...x, valor: valorDe(escala, x.desempeno) })),
    calificaciones: calificacionesPorParcial(actividades, escala, asignaturas),
  }
}

// PUT /formatos/:id (alumno). En el formato O no se tocan las calificaciones ni la retroalimentación final que
// captura el Mentor de UE en el cierre.
export async function editar(user, id, body = {}) {
  const contenido = validarContenido(body.contenido)
  return db.tx(async (t) => {
    const { rel, asignacion } = await formatoVisible(user, id, { bloquear: true, x: t })
    exigirEditablePorAlumno(rel, asignacion)
    const nuevo = { ...contenido }
    if (rel.clave === 'O') {
      for (const k of CLAVES_DEL_MENTOR_EN_O) {
        if (rel.contenido && k in rel.contenido) nuevo[k] = rel.contenido[k]
        else delete nuevo[k]
      }
    }
    return formatosDao.actualizarContenido(rel.id_rel, nuevo, t)
  })
}

// POST /formatos/:id/enviar (alumno): pasa a revisión del Enlace
export async function enviar(user, id) {
  return db.tx(async (t) => {
    const { rel, asignacion } = await formatoVisible(user, id, { bloquear: true, x: t })
    exigirEditablePorAlumno(rel, asignacion)
    if (rel.clave === 'N' && (await formatosDao.contarActividadesDeParcial(rel.id_asignacion, rel.parcial, t)) === 0) {
      throw new HttpError(422, 'Captura al menos una actividad antes de enviar el reporte a revisión')
    }
    await asignacionesDao.registrarBitacora(rel.id_asignacion, user.id_cat_user, 'FORMATO_ENVIADO', etiqueta(rel), t)
    return formatosDao.marcarEnviado(rel.id_rel, t)
  })
}

// PUT /formatos/:id/revisar (Enlace): acepta o rechaza con observaciones
export async function revisar(user, id, body) {
  const { decision, observaciones } = validarRevision(body)
  return db.tx(async (t) => {
    const { rel } = await formatoVisible(user, id, { bloquear: true, x: t })
    if (rel.estatus !== 'EN_REVISION') throw new HttpError(409, 'El formato no está en revisión')
    await asignacionesDao.registrarBitacora(rel.id_asignacion, user.id_cat_user, `FORMATO_${decision}`,
      observaciones ? `${etiqueta(rel)}: ${observaciones}` : etiqueta(rel), t)
    return formatosDao.revisar(rel.id_rel, decision, observaciones, t)
  })
}

// GET /revision?estatus= (Enlace)
export async function colaRevision(user, query = {}, idTrackingReq) {
  const filas = await formatosDao.colaRevision(validarEstatusFormato(query.estatus))
  if (!filas.length) return []
  const asigs = await listarAsignaciones(user, { idsAsignacion: [...new Set(filas.map((f) => f.id_asignacion))] }, idTrackingReq)
  const porId = new Map(asigs.map((a) => [a.id_asignacion, a]))
  return filas.map((f) => ({ ...f, asignacion: porId.get(f.id_asignacion) }))
}
