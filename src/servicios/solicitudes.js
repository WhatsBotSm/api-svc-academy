import { db } from '../configuraciones/baseDatos.js'
import * as asignacionesDao from '../dao/asignaciones.js'
import * as empresasDao from '../dao/empresas.js'
import * as solicitudesDao from '../dao/solicitudes.js'
import { HttpError } from '../funciones/utilerias/httpError.js'
import { validarId } from '../funciones/validaciones/comunes.js'
import { validarEstatusSolicitud, validarRespuesta, validarSolicitud } from '../funciones/validaciones/solicitudes.js'
import { empresaDe } from './empresas.js'
import { dictamenDe, exigirPuedeContinuar } from './evaluacionesIngreso.js'
import { resolverNombres } from './personas.js'

// GET /alumno/catalogo: empresas activas con sus iniciativas y el cupo libre de cada una. Vacío si el alumno ya
// tiene una asignación activa: solo ve sus solicitudes.
export async function catalogo(user) {
  if (user.id_alumno && (await asignacionesDao.activaDeAlumno(user.id_alumno))) return []
  const [empresas, iniciativas] = await Promise.all([empresasDao.listarActivas(), empresasDao.listarIniciativasConCupo()])
  return empresas.map((e) => ({ ...e, iniciativas: iniciativas.filter((i) => i.id_empresa === e.id_empresa) }))
}

// GET /alumno/solicitudes
export const misSolicitudes = (user) => solicitudesDao.listarDeAlumno(user.id_alumno)

// POST /alumno/solicitudes: una solicitud abierta a la vez y nunca con una asignación activa.
export async function crear(user, body) {
  const d = validarSolicitud(body)
  // Con un NA en las evaluaciones de ingreso (o promedio insuficiente) no puede aplicar al programa dual
  if ((await dictamenDe(user.id_alumno)).estatus === 'NO_APTO') {
    throw new HttpError(409, 'De acuerdo con tus evaluaciones de ingreso no eres apto para el programa de Educación Dual. Para más información acude con el Enlace de Educación Dual')
  }
  const empresa = await empresasDao.buscarActiva(d.id_empresa)
  if (!empresa) throw new HttpError(404, 'Unidad económica no encontrada')
  if (empresa.cupo_actual <= 0) throw new HttpError(409, 'La unidad económica no tiene cupo disponible')
  if (d.id_iniciativa_empresa) {
    const ini = await empresasDao.iniciativaConCupo(d.id_iniciativa_empresa)
    if (!ini || ini.id_empresa !== d.id_empresa) throw new HttpError(400, 'La iniciativa no pertenece a esa unidad económica')
    if (ini.cupo_disponible <= 0) throw new HttpError(409, 'La iniciativa no tiene cupo disponible')
  }

  return db.tx(async (t) => {
    await solicitudesDao.bloquearAlumno(user.id_alumno, t)
    if (await asignacionesDao.activaDeAlumno(user.id_alumno, t)) throw new HttpError(409, 'Ya tienes una unidad económica asignada')
    if (await solicitudesDao.otraAbierta(user.id_alumno, null, t)) {
      throw new HttpError(409, 'Ya tienes una solicitud abierta; cancélala para enviar otra')
    }
    // Ya aceptado y en espera de que el Enlace lo asigne. Si ya tuvo su estancia ahí, puede pedir otra.
    const vigente = await solicitudesDao.vigenteDeAlumno(user.id_alumno, t)
    if (vigente?.estatus === 'ACEPTADA' && !(await asignacionesDao.tuvoEnEmpresa(user.id_alumno, vigente.id_empresa, t))) {
      throw new HttpError(409, `Ya fuiste aceptado en ${vigente.empresa}; acude con el Enlace de Educación Dual para tu asignación`)
    }
    return solicitudesDao.crear({ ...d, id_alumno: user.id_alumno }, t)
  })
}

// DELETE /alumno/solicitudes/:id (la cancela; no se borra)
export async function cancelar(user, id) {
  const fila = await solicitudesDao.cancelarPropia(validarId(id, 'id_solicitud'), user.id_alumno)
  if (!fila) throw new HttpError(404, 'No hay una solicitud abierta con ese identificador')
  return fila
}

// GET /enlace/solicitudes?estatus=
export async function listarParaEnlace(query, idTrackingReq) {
  const filas = await solicitudesDao.listarTodas({ estatus: validarEstatusSolicitud(query.estatus, { opcionalVacio: true }) })
  const nombres = await resolverNombres({ persona_ids: filas.map((f) => f.id_persona) }, idTrackingReq)
  return filas.map((f) => ({ ...f, alumno: nombres.persona(f.id_persona) }))
}

// PUT /enlace/solicitudes/:id. Reabrir (PENDIENTE / EN_PROCESO) no puede dejar al alumno con dos abiertas.
// Un alumno no apto (evaluaciones de ingreso) no avanza: ni EN_PROCESO ni ACEPTADA. Para ACEPTADA,
// además, debe tener todas las evaluaciones registradas y ser apto.
export async function cambiarEstatus(idTexto, body = {}) {
  const id = validarId(idTexto, 'id_solicitud')
  const estatus = validarEstatusSolicitud(body.estatus)
  const previa = await solicitudesDao.buscarPorId(id)
  if (!previa) throw new HttpError(404, 'Solicitud no encontrada')
  if (['EN_PROCESO', 'ACEPTADA'].includes(estatus)) {
    await exigirPuedeContinuar(previa.id_alumno, { exigirApto: estatus === 'ACEPTADA' })
  }
  return db.tx(async (t) => {
    const actual = await solicitudesDao.buscarPorId(id, t)
    if (!actual) throw new HttpError(404, 'Solicitud no encontrada')
    await solicitudesDao.bloquearAlumno(actual.id_alumno, t)
    if (solicitudesDao.ESTATUS_ABIERTOS.includes(estatus) && (await solicitudesDao.otraAbierta(actual.id_alumno, id, t))) {
      throw new HttpError(409, 'El alumno ya tiene otra solicitud abierta')
    }
    return solicitudesDao.actualizarEstatus(id, estatus, t)
  })
}

// La unidad económica ve la solicitud hasta que el alumno pasa sus evaluaciones de ingreso (APTO). Las que ya
// tienen respuesta siguen visibles aunque después cambien las evaluaciones.
const visibleParaEmpresa = async (s) => !!s.fecha_respuesta || (await dictamenDe(s.id_alumno)).estatus === 'APTO'

// Resultado de la entrevista con la unidad económica: ACEPTADA o CANCELADA con su motivo. `idEmpresa`: quien responde
// es el Mentor de UE, que solo atiende las solicitudes abiertas de su empresa; el Enlace también puede corregirlas.
async function responder(idTexto, body, user, idEmpresa = null) {
  const id = validarId(idTexto, 'id_solicitud')
  const { acepta, respuesta } = validarRespuesta(body)
  const buscar = async (x) => {
    const s = await solicitudesDao.buscarPorId(id, x)
    if (!s || (idEmpresa && s.id_empresa !== idEmpresa)) throw new HttpError(404, 'Solicitud no encontrada')
    return s
  }
  const previa = await buscar()
  if (idEmpresa && !(await visibleParaEmpresa(previa))) throw new HttpError(404, 'Solicitud no encontrada')
  if (acepta && !idEmpresa) await exigirPuedeContinuar(previa.id_alumno, { exigirApto: true })
  return db.tx(async (t) => {
    await solicitudesDao.bloquearAlumno(previa.id_alumno, t)
    const s = await buscar(t)
    if (idEmpresa && !solicitudesDao.ESTATUS_ABIERTOS.includes(s.estatus)) throw new HttpError(409, 'Esa solicitud ya fue atendida')
    if (await asignacionesDao.activaDeAlumno(s.id_alumno, t)) throw new HttpError(409, 'El alumno ya tiene una asignación activa')
    if (acepta) {
      if (await solicitudesDao.otraAbierta(s.id_alumno, id, t)) throw new HttpError(409, 'El alumno ya tiene otra solicitud abierta')
      const empresa = await empresasDao.buscarActiva(s.id_empresa, t)
      if (!empresa || empresa.cupo_actual <= 0) throw new HttpError(409, 'La unidad económica no tiene cupo disponible o está inactiva')
    }
    return solicitudesDao.responder(id, { estatus: acepta ? 'ACEPTADA' : 'CANCELADA', respuesta, id_cat_user: user.id_cat_user }, t)
  })
}

// PUT /enlace/solicitudes/:id/entrevista-ue (el alumno le notificó al Enlace el resultado)
export const registrarEntrevista = (idTexto, body, user) => responder(idTexto, body, user)

// PUT /mentor-ue/solicitudes/:id
export async function responderComoEmpresa(user, idTexto, body) {
  const { id_solicitud, estatus, respuesta, fecha_respuesta } = await responder(idTexto, body, user, empresaDe(user))
  return { id_solicitud, estatus, respuesta, fecha_respuesta }
}

// GET /mentor-ue/solicitudes: las de su empresa cuyos alumnos ya pasaron las evaluaciones de ingreso, sin sus resultados
export async function listarParaEmpresa(user, query, idTrackingReq) {
  const todas = await solicitudesDao.listarTodas({
    estatus: validarEstatusSolicitud(query.estatus, { opcionalVacio: true }), idEmpresa: empresaDe(user),
  })
  const visibles = await Promise.all(todas.map(visibleParaEmpresa))
  const filas = todas.filter((_, i) => visibles[i])
  const nombres = await resolverNombres({ persona_ids: filas.map((f) => f.id_persona) }, idTrackingReq)
  return filas.map((f) => ({
    id_solicitud: f.id_solicitud, estatus: f.estatus, notas: f.notas, nombre_proyecto: f.nombre_proyecto,
    fecha_solicitud: f.fecha_solicitud, respuesta: f.respuesta, fecha_respuesta: f.fecha_respuesta,
    matricula: f.matricula, cuatrimestre_actual: f.cuatrimestre_actual, nombre_carrera: f.nombre_carrera, version: f.version,
    alumno: nombres.persona(f.id_persona),
  }))
}
