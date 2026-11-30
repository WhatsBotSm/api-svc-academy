import { db } from '../configuraciones/baseDatos.js'

// Origen: GET /enlace/competencias?programa= del boceto
export const listar = (idPrograma, x = db) =>
  x.all(
    `SELECT * FROM cat_competencia ${idPrograma ? 'WHERE id_cat_programa_educativo = $1' : ''}
      ORDER BY id_cat_programa_educativo,
               NULLIF(regexp_replace(no_competencia, '\\D', '', 'g'), '')::int NULLS LAST, no_competencia`,
    idPrograma ? [idPrograma] : [],
  )

export const asignaturasDe = (ids, x = db) =>
  x.all(
    `SELECT r.id_cat_competencia, a.id_asignatura, a.clave, a.nombre, a.ambito_evaluacion
       FROM rel_competencia_asignatura r JOIN asignatura a USING (id_asignatura)
      WHERE r.id_cat_competencia = ANY($1::int[]) ORDER BY a.clave`,
    [ids],
  )

export const actividadesPorCompetencia = (ids, x = db) =>
  x.all(
    `SELECT id_cat_competencia, COUNT(*)::int AS n FROM actividades WHERE id_cat_competencia = ANY($1::int[]) GROUP BY 1`,
    [ids],
  )

export const bloquear = (id, x) =>
  x.one(`SELECT id_cat_competencia, id_cat_programa_educativo FROM cat_competencia WHERE id_cat_competencia = $1 FOR UPDATE`, [id])

// no_competencia es varchar en el DDL real: MAX() ordenaría '10' antes que '9'; se toma el mayor número.
export const siguienteNumero = async (idPrograma, x) =>
  String((await x.one(
    `SELECT COALESCE(MAX(NULLIF(regexp_replace(no_competencia, '\\D', '', 'g'), '')::int), 0) + 1 AS n
       FROM cat_competencia WHERE id_cat_programa_educativo = $1`,
    [idPrograma],
  )).n)

export const crear = ({ no_competencia, descripcion_competencia, id_cat_programa_educativo }, x) =>
  x.one(
    `INSERT INTO cat_competencia (no_competencia, descripcion_competencia, id_cat_programa_educativo)
     VALUES ($1, $2, $3) RETURNING *`,
    [no_competencia, descripcion_competencia, id_cat_programa_educativo],
  )

export const actualizar = (id, { no_competencia, descripcion_competencia }, x) =>
  x.one(
    `UPDATE cat_competencia SET no_competencia = COALESCE($1, no_competencia), descripcion_competencia = $2
      WHERE id_cat_competencia = $3 RETURNING *`,
    [no_competencia, descripcion_competencia, id],
  )

export const idsAsignaturas = async (id, x) =>
  (await x.all(`SELECT id_asignatura FROM rel_competencia_asignatura WHERE id_cat_competencia = $1`, [id])).map((r) => r.id_asignatura)

export const reemplazarAsignaturas = async (id, ids, x) => {
  await x.query(`DELETE FROM rel_competencia_asignatura WHERE id_cat_competencia = $1`, [id])
  await x.query(`INSERT INTO rel_competencia_asignatura (id_cat_competencia, id_asignatura) SELECT $1, unnest($2::int[])`, [id, ids])
}

// ¿Hay actividades de alumnos con esta competencia (opcionalmente, en alguna de esas asignaturas)?
export const tieneActividades = async (id, idsAsignaturas, x = db) =>
  Boolean(await x.one(
    `SELECT 1 FROM actividades WHERE id_cat_competencia = $1 ${idsAsignaturas ? 'AND id_asignatura = ANY($2::int[])' : ''} LIMIT 1`,
    idsAsignaturas ? [id, idsAsignaturas] : [id],
  ))

export const eliminar = async (id, x) => {
  await x.query(`DELETE FROM rel_competencia_asignatura WHERE id_cat_competencia = $1`, [id])
  return x.one(`DELETE FROM cat_competencia WHERE id_cat_competencia = $1 RETURNING id_cat_competencia`, [id])
}

// Se bloquea el programa para que dos altas simultáneas no tomen el mismo número de competencia.
export const bloquearPrograma = (id, x) =>
  x.one(`SELECT id_cat_programa_educativo, activo FROM cat_programa_educativo WHERE id_cat_programa_educativo = $1 FOR UPDATE`, [id])
