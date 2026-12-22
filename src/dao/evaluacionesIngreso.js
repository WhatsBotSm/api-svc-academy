import { db } from '../configuraciones/baseDatos.js'

// Evaluaciones de ingreso registradas de un alumno, con el nivel de la escala (migración 003).
// cat_escala.valor es numeric: se convierte a número aquí.
export const deAlumno = (idAlumno, x = db) =>
  x.all(
    `SELECT ev.tipo, ev.observaciones, ev.fecha_registro, ev.fecha_actualizacion,
            e.id_cat_escala, e."version", e.codigo, e.nombre, e.valor::float8 AS valor
       FROM evaluacion_ingreso ev JOIN cat_escala e USING (id_cat_escala)
      WHERE ev.id_alumno = $1`,
    [idAlumno],
  )

// Escala de desempeño de la versión del programa del alumno
export const escalaDeAlumno = (idAlumno, x = db) =>
  x.all(
    `SELECT e.id_cat_escala, e."version", e.codigo, e.nombre, e.valor::float8 AS valor, e.orden
       FROM cat_escala e
       JOIN cat_programa_educativo p ON p."version" = e."version"
       JOIN alumno al ON al.id_cat_programa_educativo = p.id_cat_programa_educativo
      WHERE al.id_alumno = $1 ORDER BY e.orden`,
    [idAlumno],
  )

export const guardar = ({ id_alumno, tipo, id_cat_escala, observaciones, id_cat_user }, x = db) =>
  x.query(
    `INSERT INTO evaluacion_ingreso (id_alumno, tipo, id_cat_escala, observaciones, id_cat_user_registro)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (id_alumno, tipo) DO UPDATE
        SET id_cat_escala = EXCLUDED.id_cat_escala, observaciones = EXCLUDED.observaciones,
            id_cat_user_registro = EXCLUDED.id_cat_user_registro, fecha_actualizacion = NOW()`,
    [id_alumno, tipo, id_cat_escala, observaciones, id_cat_user],
  )

// La devuelve a PENDIENTE (para corregir una captura equivocada)
export const borrar = (idAlumno, tipo, x = db) =>
  x.one(`DELETE FROM evaluacion_ingreso WHERE id_alumno = $1 AND tipo = $2 RETURNING id_evaluacion_ingreso`, [idAlumno, tipo])
