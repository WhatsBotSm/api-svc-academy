import { db } from '../configuraciones/baseDatos.js'

// Origen: GET /auth/programas del boceto (catálogo público para el formulario de registro)
export const listarActivos = (x = db) =>
  x.all(
    `SELECT id_cat_programa_educativo AS id, nombre_carrera, version, duracion, division
       FROM cat_programa_educativo WHERE activo ORDER BY nombre_carrera, version`,
  )

export const buscarActivo = (id, x = db) =>
  x.one(`SELECT id_cat_programa_educativo FROM cat_programa_educativo WHERE id_cat_programa_educativo = $1 AND activo`, [id])
