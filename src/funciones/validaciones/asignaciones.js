import { HttpError } from '../utilerias/httpError.js'
import { opcional, validarEntero, validarId, validarLargos } from './comunes.js'

export const ESTATUS_ASIGNACION = ['ACTIVA', 'FINALIZADA', 'CANCELADA']
const MAX_MATERIAS = 30

// Permanencia en Educación Dual, en cuatrimestres, y último cuatrimestre del plan de estudios según la versión del
// programa. El front ofrece las mismas opciones (src/lib/programas.ts).
const MIN_CUATRIMESTRES_DUAL = 3
const PLAN_2020 = { maxDuracion: 5, ultimoCuatrimestre: 11 }
const PLAN_2024 = { maxDuracion: 7, ultimoCuatrimestre: 10 }
const planDe = (version) => (String(version ?? '').trim().startsWith('2020') ? PLAN_2020 : PLAN_2024)

const idOpcional = (v, nombre) => (v == null || v === '' ? null : validarId(v, nombre))

// Acepta 3, "3" o "3 cuatrimestres". Otra unidad (ej. "4 meses") no es válida.
function validarDuracion(valor) {
  const n = Number(/^(\d{1,2})(\s+cuatrimestres?)?$/i.exec(String(valor ?? '').trim())?.[1])
  if (!n) throw new HttpError(400, 'Indica la duración de la estancia en cuatrimestres')
  return n
}

// POST /enlace/asignaciones
export function validarAsignacion(b = {}) {
  if (!Array.isArray(b.ids_asignaturas) || b.ids_asignaturas.length === 0) {
    throw new HttpError(400, 'Selecciona al menos una materia de la estancia')
  }
  if (b.ids_asignaturas.length > MAX_MATERIAS) throw new HttpError(400, `Máximo ${MAX_MATERIAS} materias por asignación`)
  const d = {
    id_alumno: validarId(b.id_alumno, 'Alumno'),
    id_empresa: validarId(b.id_empresa, 'Unidad económica'),
    id_iniciativa_empresa: idOpcional(b.id_iniciativa_empresa, 'Iniciativa'),
    id_mentor_ue: idOpcional(b.id_mentor_ue, 'Mentor de UE'),
    id_personal_dual: idOpcional(b.id_personal_dual, 'Mentor Académico'),
    cuatrimestre: validarEntero(b.cuatrimestre, 'Cuatrimestre', { min: 1, max: 11 }),
    cuatrimestres_estancia: validarDuracion(b.duracion_estancia_dual),
    dias_asistencia: opcional(b.dias_asistencia),
    horario: opcional(b.horario),
    ids_asignaturas: [...new Set(b.ids_asignaturas.map((v) => validarId(v, 'Materia')))],
  }
  validarLargos([['Los días de asistencia', d.dias_asistencia, 100], ['El horario', d.horario, 100]])
  return d
}

// Reglas que dependen del alumno: la estancia empieza después del cuatrimestre que cursa y dura lo que permite su plan
export function validarEstanciaPorPlan({ cuatrimestre, cuatrimestres_estancia: duracion }, { cuatrimestre_actual: actual, version }) {
  const { maxDuracion, ultimoCuatrimestre } = planDe(version)
  if (actual == null) throw new HttpError(409, 'El alumno no tiene registrado su cuatrimestre actual')
  if (cuatrimestre <= actual) throw new HttpError(400, `El cuatrimestre de la estancia debe ser posterior al que cursa el alumno (${actual}º)`)
  if (cuatrimestre > ultimoCuatrimestre) throw new HttpError(400, `El plan ${version} termina en el ${ultimoCuatrimestre}º cuatrimestre`)
  if (duracion < MIN_CUATRIMESTRES_DUAL || duracion > maxDuracion) {
    throw new HttpError(400, `Para el plan ${version} la estancia debe durar entre ${MIN_CUATRIMESTRES_DUAL} y ${maxDuracion} cuatrimestres`)
  }
}

// PUT /asignaciones/:id/proyecto
export function validarProyecto(b = {}) {
  const nombre = opcional(b.nombre_proyecto)
  if (!nombre) throw new HttpError(400, 'Escribe el nombre del proyecto')
  validarLargos([['El nombre del proyecto', nombre, 250]])
  return nombre
}

// PUT /enlace/asignaciones/:id/mentores: al menos uno de los dos
export function validarMentores(b = {}) {
  const d = {
    id_personal_dual: idOpcional(b.id_personal_dual, 'Mentor Académico'),
    id_mentor_ue: idOpcional(b.id_mentor_ue, 'Mentor de UE'),
  }
  if (!d.id_personal_dual && !d.id_mentor_ue) throw new HttpError(400, 'Indica el Mentor Académico o el Mentor de UE')
  return d
}

// PUT /enlace/asignaciones/:id/estatus y filtro ?estatus=
export function validarEstatusAsignacion(valor, { opcionalVacio = false } = {}) {
  if (opcionalVacio && (valor === undefined || valor === '')) return null
  if (!ESTATUS_ASIGNACION.includes(valor)) throw new HttpError(400, 'Estatus inválido')
  return valor
}
