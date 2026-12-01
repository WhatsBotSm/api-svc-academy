import { HttpError } from '../utilerias/httpError.js'
import { opcional, texto, validarEntero, validarId, validarLargos } from './comunes.js'

// El Anexo C de la propuesta técnica tiene competencias que abarcan muchas asignaturas (el boceto limitaba a 2).
const MAX_ASIGNATURAS = 50

// POST /enlace/competencias y PUT /enlace/competencias/:id
export function validarCompetencia(b = {}, { conPrograma = false } = {}) {
  if (!Array.isArray(b.ids_asignaturas) || b.ids_asignaturas.length === 0) {
    throw new HttpError(400, 'Una competencia abarca al menos una asignatura')
  }
  if (b.ids_asignaturas.length > MAX_ASIGNATURAS) throw new HttpError(400, `Máximo ${MAX_ASIGNATURAS} asignaturas por competencia`)
  const no = b.no_competencia
  const d = {
    descripcion_competencia: texto(b.descripcion_competencia),
    // no_competencia es texto en el DDL real; si no llega, el servicio asigna el siguiente número
    no_competencia: no == null || no === '' ? null : typeof no === 'number' ? String(no) : texto(no),
    ids_asignaturas: [...new Set(b.ids_asignaturas.map((v) => validarId(v, 'Asignatura')))],
    ...(conPrograma ? { id_cat_programa_educativo: validarId(b.id_cat_programa_educativo, 'Programa educativo') } : {}),
  }
  if (!d.descripcion_competencia) throw new HttpError(400, 'La descripción de la competencia es obligatoria')
  validarLargos([['El número de competencia', d.no_competencia, 50], ['La descripción', d.descripcion_competencia, 5000]])
  return d
}

// POST /enlace/planeacion y PUT /enlace/planeacion/:id
export function validarTema(b = {}, { alta = false } = {}) {
  const d = {
    titulo: texto(b.titulo),
    descripcion: opcional(b.descripcion),
    resultado_esperado: opcional(b.resultado_esperado),
    ...(alta
      ? { id_asignatura: validarId(b.id_asignatura, 'Asignatura'), parcial: validarEntero(b.parcial, 'Parcial', { min: 1, max: 3 }) }
      : {}),
  }
  if (!d.titulo) throw new HttpError(400, 'El título es obligatorio')
  validarLargos([['El título', d.titulo, 250], ['La descripción', d.descripcion, 5000], ['El resultado esperado', d.resultado_esperado, 5000]])
  return d
}
