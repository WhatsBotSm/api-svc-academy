import { db } from '../configuraciones/baseDatos.js'

// Lecturas que arman el expediente de una asignación (detalle, formatos imprimibles, evaluación).
// Origen: las consultas de GET /asignaciones/:id y GET /formatos/:id/imprimible del boceto.

export const asignaturasDe = (idAsignacion, x = db) =>
  x.all(
    `SELECT s.* FROM rel_asignacion_asignatura r JOIN asignatura s USING (id_asignatura)
      WHERE r.id_asignacion = $1 ORDER BY s.clave, s.id_asignatura`,
    [idAsignacion],
  )

export const puestosDe = (idAsignacion, x = db) =>
  x.all(`SELECT * FROM puesto WHERE id_asignacion = $1 ORDER BY id_puesto`, [idAsignacion])

// cat_escala.valor es numeric(5,2) en el DDL real: pg lo entrega como texto ('10.00') y el promedio sumaría
// cadenas. Se convierte a número aquí.
export const escalaDe = (idAsignacion, x = db) =>
  x.all(
    `SELECT e.id_cat_escala, e."version", e.codigo, e.nombre, e.valor::float8 AS valor, e.orden
       FROM cat_escala e
       JOIN cat_programa_educativo p ON p."version" = e."version"
       JOIN asignacion a ON a.id_cat_programa_educativo = p.id_cat_programa_educativo
      WHERE a.id_asignacion = $1 ORDER BY e.orden`,
    [idAsignacion],
  )

// Competencias del programa que tocan alguna materia de la estancia, con esas materias
export async function competenciasDe(idAsignacion, idPrograma, x = db) {
  const [comps, rels] = await Promise.all([
    x.all(
      `SELECT c.* FROM cat_competencia c
        WHERE c.id_cat_programa_educativo = $1
          AND EXISTS (SELECT 1 FROM rel_competencia_asignatura r
                        JOIN rel_asignacion_asignatura ra ON ra.id_asignatura = r.id_asignatura
                       WHERE r.id_cat_competencia = c.id_cat_competencia AND ra.id_asignacion = $2)
        ORDER BY NULLIF(regexp_replace(c.no_competencia, '\\D', '', 'g'), '')::int NULLS LAST, c.no_competencia`,
      [idPrograma, idAsignacion],
    ),
    x.all(
      `SELECT r.id_cat_competencia, s.id_asignatura, s.clave, s.nombre, s.ambito_evaluacion
         FROM rel_competencia_asignatura r
         JOIN asignatura s USING (id_asignatura)
         JOIN rel_asignacion_asignatura ra ON ra.id_asignatura = s.id_asignatura
        WHERE ra.id_asignacion = $1 ORDER BY s.clave`,
      [idAsignacion],
    ),
  ])
  return comps.map((c) => ({
    ...c,
    asignaturas: rels.filter((r) => r.id_cat_competencia === c.id_cat_competencia)
      .map(({ id_cat_competencia: _c, ...a }) => a),
  }))
}

export const temasDe = (idAsignacion, x = db) =>
  x.all(
    `SELECT pt.* FROM planeacion_tema pt JOIN rel_asignacion_asignatura ra USING (id_asignatura)
      WHERE ra.id_asignacion = $1 ORDER BY pt.id_asignatura, pt.parcial, pt.orden`,
    [idAsignacion],
  )

export const actividadesDe = (idAsignacion, parcial, x = db) =>
  x.all(
    `SELECT ac.*, c.no_competencia, c.descripcion_competencia, a.clave AS clave_asignatura, a.nombre AS nombre_asignatura,
            a.ambito_evaluacion
       FROM actividades ac
       JOIN cat_competencia c ON c.id_cat_competencia = ac.id_cat_competencia
       JOIN asignatura a ON a.id_asignatura = ac.id_asignatura
      WHERE ac.id_asignacion = $1 ${parcial ? 'AND ac.parcial = $2' : ''}
      ORDER BY ac.parcial, NULLIF(regexp_replace(c.no_competencia, '\\D', '', 'g'), '')::int NULLS LAST, a.clave, ac.id_actividades`,
    parcial ? [idAsignacion, parcial] : [idAsignacion],
  )

export const formatosDe = (idAsignacion, x = db) =>
  x.all(
    `SELECT r.id_rel, r.parcial, r.estatus, r.estatus_evaluacion, r.observaciones, r.fecha_envio, r.fecha_revision,
            f.clave, f.codigo, f.nombre
       FROM rel_formato_asignacion r JOIN cat_formato f USING (id_formatos)
      WHERE r.id_asignacion = $1 ORDER BY f.clave, r.parcial`,
    [idAsignacion],
  )

export const programaDe = (id, x = db) => x.one(`SELECT * FROM cat_programa_educativo WHERE id_cat_programa_educativo = $1`, [id])
export const empresaDe = (id, x = db) => x.one(`SELECT * FROM empresa WHERE id_empresa = $1`, [id])
export const iniciativaDe = (id, x = db) => x.one(`SELECT * FROM iniciativa_empresa WHERE id_iniciativa_empresa = $1`, [id])

// Reportes de actividades (Ñ) de la asignación con su periodo y su evaluación: el formato O los usa como
// "periodo" de cada matriz de evaluación.
export const reportesDe = (idAsignacion, x = db) =>
  x.all(
    `SELECT r.parcial, r.estatus, r.estatus_evaluacion, r.fecha_evaluacion,
            r.contenido->>'periodo_inicio' AS periodo_inicio, r.contenido->>'periodo_fin' AS periodo_fin
       FROM rel_formato_asignacion r JOIN cat_formato f USING (id_formatos)
      WHERE r.id_asignacion = $1 AND f.clave = 'N' ORDER BY r.parcial`,
    [idAsignacion],
  )
