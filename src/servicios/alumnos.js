import { db } from '../configuraciones/baseDatos.js'
import * as alumnoDao from '../dao/alumno.js'
import * as programasDao from '../dao/programas.js'
import { resolver } from '../funciones/personal/clientePersonal.js'
import { HttpError } from '../funciones/utilerias/httpError.js'
import { validarCambioPrograma, validarCuatrimestrePorPlan, validarPerfilAlumno } from '../funciones/validaciones/alumnos.js'
import { validarId } from '../funciones/validaciones/comunes.js'
import { dictamenDe } from './evaluacionesIngreso.js'
import { resolverNombres } from './personas.js'

const MENSAJES_DUPLICADO = {
  alumno_matricula_key: 'Esa matrícula ya tiene un perfil académico',
}

// La matrícula no se captura aquí: es el id_externo de la persona en personal (la validó la
// Universidad, o la capturó el Enlace). Así academy y personal no pueden quedar con matrículas distintas.
async function crearPerfil(idPersona, { id_programa, cuatrimestre_actual }, idTrackingReq) {
  const persona = (await resolver({ persona_ids: [idPersona] }, idTrackingReq)).personas[idPersona]
  if (!persona) throw new HttpError(404, 'Persona no encontrada')
  if (persona.rol !== 'ALUMNO') throw new HttpError(409, 'La cuenta de esa persona no es de alumno')
  if (!persona.id_externo) throw new HttpError(409, 'La cuenta no tiene matrícula registrada; contacta al Enlace dual')
  const programa = await programasDao.buscarActivo(id_programa)
  if (!programa) throw new HttpError(400, 'Programa educativo inválido')
  validarCuatrimestrePorPlan(cuatrimestre_actual, programa.version)

  try {
    const idAlumno = await db.tx(async (t) => {
      if ((await alumnoDao.buscarPorPersona(idPersona, t)).length) {
        throw new HttpError(409, 'Ya existe un perfil académico para esta cuenta')
      }
      return (await alumnoDao.crear({
        matricula: persona.id_externo, cuatrimestre: cuatrimestre_actual, id_programa, id_persona: idPersona,
      }, t)).id_alumno
    })
    return alumnoDao.obtenerPerfil(idAlumno)
  } catch (e) {
    if (e.code === '23505' && MENSAJES_DUPLICADO[e.constraint]) throw new HttpError(409, MENSAJES_DUPLICADO[e.constraint])
    throw e
  }
}

// GET /alumno/perfil
export async function obtenerMiPerfil(user) {
  if (!user.id_alumno) throw new HttpError(404, 'Aún no tienes perfil académico')
  return alumnoDao.obtenerPerfil(user.id_alumno)
}

// POST /alumno/perfil: el alumno recién registrado completa su programa y cuatrimestre.
export async function crearMiPerfil(user, body, idTrackingReq) {
  if (user.id_alumno) throw new HttpError(409, 'Ya tienes un perfil académico')
  return crearPerfil(user.id_persona, validarPerfilAlumno(body), idTrackingReq)
}

// PUT /alumno/perfil: el alumno modifica su carrera y su cuatrimestre actual. No puede cambiar de plan de
// estudios (2020 / 2024): eso solo lo hace el Enlace, dejando la razón (PUT /enlace/alumnos/:id/programa).
// La carrera no cambia mientras tenga una asignación activa (su estancia, formatos y asignaturas dependen de ella).
export async function actualizarMiPerfil(user, body) {
  if (!user.id_alumno) throw new HttpError(404, 'Aún no tienes perfil académico')
  const d = validarPerfilAlumno(body)
  const programa = await programasDao.buscarActivo(d.id_programa)
  if (!programa) throw new HttpError(400, 'Programa educativo inválido')
  validarCuatrimestrePorPlan(d.cuatrimestre_actual, programa.version)

  const actual = await alumnoDao.obtenerPerfil(user.id_alumno)
  if (String(programa.version ?? '') !== String(actual.version ?? '')) {
    throw new HttpError(403, 'No puedes cambiar tu plan de estudios; solicítalo al Enlace de Educación Dual')
  }
  if (actual.asignado && actual.id_cat_programa_educativo !== d.id_programa) {
    throw new HttpError(409, 'No puedes cambiar de programa educativo mientras tienes una estancia activa; acude con el Enlace de Educación Dual')
  }
  await alumnoDao.actualizarAcademico(user.id_alumno, d)
  return alumnoDao.obtenerPerfil(user.id_alumno)
}

// PUT /enlace/alumnos/:id/programa: el Enlace cambia la carrera y/o el plan del alumno. La razón es
// obligatoria y el cambio queda en bitacora_cambio_programa. No se cambia con una estancia activa.
export async function cambiarProgramaPorEnlace(idTexto, body, user) {
  const idAlumno = validarId(idTexto, 'id_alumno')
  const d = validarCambioPrograma(body)
  const actual = await alumnoDao.obtenerPerfil(idAlumno)
  if (!actual) throw new HttpError(404, 'Alumno no encontrado')
  if (actual.asignado) throw new HttpError(409, 'El alumno tiene una estancia activa: finalízala o cancélala antes de cambiar su programa')
  const programa = await programasDao.buscarActivo(d.id_programa)
  if (!programa) throw new HttpError(400, 'Programa educativo inválido')
  validarCuatrimestrePorPlan(d.cuatrimestre_actual, programa.version)
  if (actual.id_cat_programa_educativo === d.id_programa && actual.cuatrimestre_actual === d.cuatrimestre_actual) {
    throw new HttpError(400, 'No hay cambios que registrar')
  }

  await db.tx(async (t) => {
    await alumnoDao.actualizarAcademico(idAlumno, d, t)
    await alumnoDao.registrarCambioPrograma({
      id_alumno: idAlumno, id_programa_anterior: actual.id_cat_programa_educativo, id_programa_nuevo: d.id_programa,
      cuatrimestre_anterior: actual.cuatrimestre_actual, cuatrimestre_nuevo: d.cuatrimestre_actual,
      razon: d.razon, id_cat_user: user.id_cat_user,
    }, t)
  })
  const [perfil, cambios] = await Promise.all([alumnoDao.obtenerPerfil(idAlumno), alumnoDao.cambiosPrograma(idAlumno)])
  return { perfil, cambios }
}

// GET /enlace/alumnos/:id/cambios-programa
export const cambiosProgramaDe = (idTexto) => alumnoDao.cambiosPrograma(validarId(idTexto, 'id_alumno'))

// POST /enlace/alumnos: el Enlace completa el perfil de una cuenta de alumno que dio de alta en personal.
export async function crearPerfilDe(body, idTrackingReq) {
  const d = validarPerfilAlumno(body, { conPersona: true })
  return crearPerfil(d.id_persona, d, idTrackingReq)
}

// GET /enlace/alumnos
export const listarPerfiles = () => alumnoDao.listar()

// GET /enlace/alumnos-sin-asignar (con el nombre del alumno desde personal y el dictamen de sus
// evaluaciones de ingreso: solo un alumno APTO puede asignarse a una unidad económica)
export async function listarSinAsignar(idTrackingReq) {
  const filas = await alumnoDao.listarSinAsignar()
  const [nombres, dictamenes] = await Promise.all([
    resolverNombres({ persona_ids: filas.map((f) => f.id_persona) }, idTrackingReq),
    Promise.all(filas.map((f) => dictamenDe(f.id_alumno))),
  ])
  return filas.map((f, i) => ({
    ...f,
    alumno: nombres.persona(f.id_persona),
    dictamen: { estatus: dictamenes[i].estatus, motivo: dictamenes[i].motivo },
  }))
}
