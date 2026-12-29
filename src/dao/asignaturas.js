import { db } from '../configuraciones/baseDatos.js'

// Origen: GET /enlace/asignaturas?programa=
export const listar = (idPrograma, x = db) =>
  x.all(
    `SELECT * FROM asignatura ${idPrograma ? 'WHERE id_cat_programa_educativo = $1' : ''} ORDER BY clave, id_asignatura`,
    idPrograma ? [idPrograma] : [],
  )

// Origen: POST /enlace/asignaturas
export const crear = (a, x = db) =>
  x.one(
    `INSERT INTO asignatura (nombre, clave, descripcion, horas_totales, ubicacion, optativa, ambito_evaluacion,
                             id_cat_programa_educativo, evidencia)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING *`,
    [a.nombre, a.clave, a.descripcion, a.horas_totales, a.ubicacion, a.optativa, a.ambito_evaluacion, a.id_cat_programa_educativo, a.evidencia],
  )

// Origen: PUT /enlace/asignaturas/:id (el programa no cambia). ambito_evaluacion: migración 002; evidencia: 004
export const actualizar = (id, a, x = db) =>
  x.one(
    `UPDATE asignatura SET nombre = $1, clave = $2, descripcion = $3, horas_totales = $4, ubicacion = $5, optativa = $6,
            ambito_evaluacion = $7, evidencia = $9
      WHERE id_asignatura = $8 RETURNING *`,
    [a.nombre, a.clave, a.descripcion, a.horas_totales, a.ubicacion, a.optativa, a.ambito_evaluacion, id, a.evidencia],
  )

// Versión del programa de una asignatura (para validar la evidencia al editarla)
export const versionDePrograma = async (idAsignatura, x = db) =>
  (await x.one(
    `SELECT p.version FROM asignatura a JOIN cat_programa_educativo p USING (id_cat_programa_educativo) WHERE a.id_asignatura = $1`,
    [idAsignatura],
  ))?.version ?? null

// Cuántas de esas asignaturas son del cuatrimestre (ubicacion es texto: "7", "7º"…)
export const contarDeCuatrimestre = async (ids, cuatrimestre, x = db) =>
  (await x.one(
    `SELECT COUNT(*)::int AS n FROM asignatura WHERE id_asignatura = ANY($1::int[]) AND ubicacion ~ $2`,
    [ids, `^\\s*0*${cuatrimestre}(\\D|$)`],
  )).n

// Cuántas de esas asignaturas pertenecen al programa (para validar las materias de una asignación)
export const contarDePrograma = async (ids, idPrograma, x = db) =>
  (await x.one(
    `SELECT COUNT(*)::int AS n FROM asignatura WHERE id_asignatura = ANY($1::int[]) AND id_cat_programa_educativo = $2`,
    [ids, idPrograma],
  )).n
