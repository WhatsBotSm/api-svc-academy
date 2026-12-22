import { db } from '../configuraciones/baseDatos.js'

// Origen: GET /enlace/planeacion?asignatura= del boceto
export const listar = (idAsignatura, x = db) =>
  x.all(
    `SELECT * FROM planeacion_tema ${idAsignatura ? 'WHERE id_asignatura = $1' : ''}
      ORDER BY id_asignatura, parcial, orden, id_planeacion_tema`,
    idAsignatura ? [idAsignatura] : [],
  )

// Se bloquea la asignatura para que dos altas simultáneas no tomen el mismo `orden`.
export const bloquearAsignatura = (id, x) => x.one(`SELECT id_asignatura FROM asignatura WHERE id_asignatura = $1 FOR UPDATE`, [id])

// Origen: POST /enlace/planeacion (el tema va al final de su parcial)
export const crear = (t, x) =>
  x.one(
    `INSERT INTO planeacion_tema (id_asignatura, parcial, orden, titulo, descripcion, resultado_esperado)
     VALUES ($1, $2, (SELECT COALESCE(MAX(orden), 0) + 1 FROM planeacion_tema WHERE id_asignatura = $1 AND parcial = $2),
             $3, $4, $5)
     RETURNING *`,
    [t.id_asignatura, t.parcial, t.titulo, t.descripcion, t.resultado_esperado],
  )

// Origen: PUT /enlace/planeacion/:id (asignatura, parcial y orden no cambian)
export const actualizar = (id, t, x = db) =>
  x.one(
    `UPDATE planeacion_tema SET titulo = $1, descripcion = $2, resultado_esperado = $3
      WHERE id_planeacion_tema = $4 RETURNING *`,
    [t.titulo, t.descripcion, t.resultado_esperado, id],
  )

export const eliminar = (id, x = db) =>
  x.one(`DELETE FROM planeacion_tema WHERE id_planeacion_tema = $1 RETURNING id_planeacion_tema`, [id])
