import { HttpError } from '../utilerias/httpError.js'
import { opcional, texto, validarBooleanoOpcional, validarEntero, validarId, validarLargos } from './comunes.js'

// La propuesta técnica (§9.5) define escalas de desempeño solo para los programas versión 2020 y 2024.
export const VERSIONES_PROGRAMA = ['2020', '2024']

const textoONumero = (v) => (typeof v === 'number' && Number.isFinite(v) ? String(v) : opcional(v))

// POST /enlace/programas y PUT /enlace/programas/:id
export function validarPrograma(b = {}) {
  const d = {
    division: texto(b.division),
    nombre_carrera: texto(b.nombre_carrera),
    duracion: textoONumero(b.duracion),
    version: typeof b.version === 'number' ? String(b.version) : texto(b.version),
    activo: validarBooleanoOpcional(b.activo, 'Activo'),
  }
  if (!d.division || !d.nombre_carrera || !d.duracion || !VERSIONES_PROGRAMA.includes(d.version)) {
    throw new HttpError(400, 'Datos del programa incompletos (división, carrera, duración y versión 2020 o 2024)')
  }
  validarLargos([['La división', d.division, 150], ['El nombre de la carrera', d.nombre_carrera, 200], ['La duración', d.duracion, 50]])
  return d
}

// POST /enlace/asignaturas y PUT /enlace/asignaturas/:id. ubicacion es el cuatrimestre en que se cursa.
export function validarAsignatura(b = {}, { conPrograma = false } = {}) {
  const d = {
    nombre: texto(b.nombre),
    clave: texto(b.clave),
    descripcion: opcional(b.descripcion),
    horas_totales: b.horas_totales == null || b.horas_totales === '' ? null : validarEntero(b.horas_totales, 'Horas totales', { min: 0, max: 5000 }),
    ubicacion: textoONumero(b.ubicacion),
    optativa: b.optativa === undefined ? false : validarBooleanoOpcional(b.optativa, 'Optativa'),
    ...(conPrograma ? { id_cat_programa_educativo: validarId(b.id_cat_programa_educativo, 'Programa educativo') } : {}),
  }
  if (!d.nombre || !d.clave) throw new HttpError(400, 'Nombre y clave son obligatorios')
  validarLargos([['El nombre', d.nombre, 200], ['La clave', d.clave, 50], ['La ubicación', d.ubicacion, 100], ['La descripción', d.descripcion, 5000]])
  return d
}
