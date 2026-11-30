import { db } from '../configuraciones/baseDatos.js'

// alumno.id_persona no es UNIQUE en el DDL real: se piden 2 filas para detectar duplicados.
export const buscarPorPersona = (idPersona, x = db) =>
  x.all(`SELECT id_alumno FROM alumno WHERE id_persona = $1 ORDER BY id_alumno LIMIT 2`, [idPersona])
