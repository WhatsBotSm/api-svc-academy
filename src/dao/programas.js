import { db } from '../configuraciones/baseDatos.js'

// Origen: GET /auth/programas del boceto (catálogo público para el formulario de registro)
export const listarActivos = (x = db) =>
  x.all(
    `SELECT id_cat_programa_educativo AS id, nombre_carrera, version, duracion, division
       FROM cat_programa_educativo WHERE activo ORDER BY nombre_carrera, version`,
  )

export const buscarActivo = (id, x = db) =>
  x.one(`SELECT id_cat_programa_educativo, version FROM cat_programa_educativo WHERE id_cat_programa_educativo = $1 AND activo`, [id])

// Origen: GET /enlace/programas (todos, también los inactivos)
export const listarTodos = (x = db) => x.all(`SELECT * FROM cat_programa_educativo ORDER BY nombre_carrera, version`)

// Origen: POST /enlace/programas
export const crear = (p, x = db) =>
  x.one(
    `INSERT INTO cat_programa_educativo (division, nombre_carrera, duracion, version, activo)
     VALUES ($1, $2, $3, $4, COALESCE($5, true)) RETURNING *`,
    [p.division, p.nombre_carrera, p.duracion, p.version, p.activo],
  )

// Origen: PUT /enlace/programas/:id
export const actualizar = (id, p, x = db) =>
  x.one(
    `UPDATE cat_programa_educativo SET division = $1, nombre_carrera = $2, duracion = $3, version = $4,
            activo = COALESCE($5, activo)
      WHERE id_cat_programa_educativo = $6 RETURNING *`,
    [p.division, p.nombre_carrera, p.duracion, p.version, p.activo, id],
  )
