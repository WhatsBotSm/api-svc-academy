import { HttpError } from '../utilerias/httpError.js'
import { opcional, texto, validarBooleanoOpcional, validarEntero, validarLargos } from './comunes.js'

const REGEX_FECHA = /^\d{4}-\d{2}-\d{2}$/

function montoOpcional(v) {
  if (v === undefined || v === null || v === '') return null
  const n = typeof v === 'string' ? Number(v) : v
  if (typeof n !== 'number' || !Number.isFinite(n) || n < 0 || n >= 1e10) throw new HttpError(400, 'Monto inválido')
  return Math.round(n * 100) / 100
}

function fechaOpcional(v, nombre) {
  if (v === undefined || v === null || v === '') return null
  // Ida y vuelta por Date: Date.parse acepta '2026-02-30' y lo recorre al 2 de marzo
  const valida = typeof v === 'string' && REGEX_FECHA.test(v) && !Number.isNaN(Date.parse(v)) &&
    new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v
  if (!valida) throw new HttpError(400, `${nombre} inválida`)
  return v
}

export const CUPO_MAXIMO = 10
function validarCupo(v) {
  const n = validarEntero(v ?? 0, 'Cupo total')
  if (n > CUPO_MAXIMO) throw new HttpError(400, `El cupo total es de máximo ${CUPO_MAXIMO} alumnos`)
  return n
}

// Tipos de apoyo: llegan los códigos y, con OTRO, su descripción. Se guardan como texto legible en empresa.apoyos,
// que es lo que se muestra y sale en los formatos. NINGUNO excluye a los demás.
const APOYOS = { TRANSPORTE: 'Transporte', COMEDOR: 'Comedor', ECONOMICO: 'Económico', OTRO: 'Otro', NINGUNO: 'Ninguno' }
function validarApoyos(tipos, otro) {
  if (tipos === undefined || tipos === null) return null
  if (!Array.isArray(tipos) || tipos.some((t) => !Object.hasOwn(APOYOS, t))) throw new HttpError(400, 'Tipo de apoyo inválido')
  if (tipos.includes('NINGUNO') && tipos.some((t) => t !== 'NINGUNO')) throw new HttpError(400, '«Ninguno» no se combina con otros apoyos')
  const detalle = opcional(otro)
  if (tipos.includes('OTRO') && !detalle) throw new HttpError(400, 'Especifica cuál es el otro apoyo')
  validarLargos([['El otro apoyo', detalle, 200]])
  return Object.keys(APOYOS).filter((t) => tipos.includes(t)).map((t) => (t === 'OTRO' ? `Otro: ${detalle}` : APOYOS[t])).join(', ') || null
}

// PUT /mentor-ue/empresa: la Unidad Económica reemplaza todos sus datos (no su estatus activo/inactivo)
export function validarEmpresa(b = {}) {
  const d = {
    razon_social: texto(b.razon_social),
    direccion: opcional(b.direccion),
    telefono: opcional(b.telefono),
    cupo_total_alumno: validarCupo(b.cupo_total_alumno),
    apoyos: validarApoyos(b.apoyos, b.apoyo_otro),
    horarios: opcional(b.horarios),
    monto: b.apoyos?.includes?.('NINGUNO') ? null : montoOpcional(b.monto), // sin apoyos el monto es N/A
    activo: null, // solo el Enlace activa o desactiva (PUT /enlace/empresas/:id/estatus)
  }
  if (!d.razon_social) throw new HttpError(400, 'La razón social es obligatoria')
  validarLargos([
    ['La razón social', d.razon_social, 250], ['La dirección', d.direccion, 300], ['El teléfono', d.telefono, 30],
    ['Los horarios', d.horarios, 5000],
  ])
  return d
}

// POST /enlace/empresas: el Enlace solo da de alta la unidad económica (razón social) para vincular a su
// Mentor de UE; el resto de la información y sus iniciativas los captura la propia Unidad Económica.
export function validarAltaEmpresa(b = {}) {
  const razon_social = texto(b.razon_social)
  if (!razon_social) throw new HttpError(400, 'La razón social es obligatoria')
  validarLargos([['La razón social', razon_social, 250]])
  return { razon_social, direccion: null, telefono: null, cupo_total_alumno: 0, apoyos: null, horarios: null, monto: null, activo: true }
}

// PUT /enlace/empresas/:id/estatus
export function validarEstatusEmpresa(b = {}) {
  const activo = validarBooleanoOpcional(b.activo, 'Activo')
  if (activo === null || activo === undefined) throw new HttpError(400, 'Indica si la unidad económica queda activa')
  return activo
}

// POST /mentor-ue/iniciativas y PUT /mentor-ue/iniciativas/:id
export function validarIniciativa(b = {}) {
  const d = {
    nombre_proyecto: texto(b.nombre_proyecto),
    descripcion: opcional(b.descripcion),
    cupo_por_iniciativa: validarEntero(b.cupo_por_iniciativa ?? 1, 'Cupo de la iniciativa', { min: 1, max: 10000 }),
    objetivo_proyecto: opcional(b.objetivo_proyecto),
    duracion: opcional(b.duracion),
    fecha_inicio: fechaOpcional(b.fecha_inicio, 'Fecha de inicio'),
    fecha_fin: fechaOpcional(b.fecha_fin, 'Fecha de fin'),
  }
  if (!d.nombre_proyecto) throw new HttpError(400, 'El nombre del proyecto es obligatorio')
  validarLargos([
    ['El nombre del proyecto', d.nombre_proyecto, 250], ['La duración', d.duracion, 50],
    ['La descripción', d.descripcion, 5000], ['El objetivo', d.objetivo_proyecto, 5000],
  ])
  if (d.fecha_inicio && d.fecha_fin && d.fecha_fin < d.fecha_inicio) {
    throw new HttpError(400, 'La fecha de fin no puede ser anterior a la de inicio')
  }
  return d
}

// PUT /mentor-ue/contactos: { responsable }. Un contacto con todo vacío queda en null (se quita).
const REGEX_CORREO = /^\S+@\S+\.\S+$/
const REGEX_LETRAS = /^\p{L}[\p{L}\s.'’-]*$/u
const REGEX_GRADO = /^\p{L}[\p{L}\s.,()/-]*$/u
const REGEX_TELEFONO = /^\d{10}$/
function validarContacto(c, quien) {
  const d = {
    grado_academico: opcional(c?.grado_academico), nombre_completo: opcional(c?.nombre_completo),
    telefono: opcional(c?.telefono), correo: opcional(c?.correo),
  }
  if (!Object.values(d).some(Boolean)) return null
  if (!d.nombre_completo) throw new HttpError(400, `Escribe el nombre completo del ${quien}`)
  if (!REGEX_LETRAS.test(d.nombre_completo) || !/\s/.test(d.nombre_completo)) throw new HttpError(400, `El nombre del ${quien} debe llevar nombre y apellido, solo con letras`)
  if (d.grado_academico && !REGEX_GRADO.test(d.grado_academico)) throw new HttpError(400, `El grado académico del ${quien} solo lleva letras`)
  if (d.telefono && !REGEX_TELEFONO.test(d.telefono)) throw new HttpError(400, `El teléfono del ${quien} debe tener 10 dígitos`)
  if (d.correo && !REGEX_CORREO.test(d.correo)) throw new HttpError(400, `El correo del ${quien} es inválido`)
  validarLargos([
    [`El grado académico del ${quien}`, d.grado_academico, 100], [`El nombre del ${quien}`, d.nombre_completo, 250],
    [`El teléfono del ${quien}`, d.telefono, 30], [`El correo del ${quien}`, d.correo, 150],
  ])
  return d
}
export const validarContactos = (b = {}) => ({
  RESPONSABLE: validarContacto(b.responsable, 'responsable de la unidad económica'),
})
