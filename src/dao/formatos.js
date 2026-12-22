import { db } from '../configuraciones/baseDatos.js'

const COLUMNAS = `r.*, f.clave, f.codigo, f.nombre`

// Origen: formatoVisible() del boceto. bloquear = FOR UPDATE (para envíos y revisiones)
export const buscar = (idRel, x = db) =>
  x.one(`SELECT ${COLUMNAS} FROM rel_formato_asignacion r JOIN cat_formato f USING (id_formatos) WHERE r.id_rel = $1`, [idRel])

export const bloquear = (idRel, x) =>
  x.one(
    `SELECT ${COLUMNAS} FROM rel_formato_asignacion r JOIN cat_formato f USING (id_formatos)
      WHERE r.id_rel = $1 FOR UPDATE OF r`,
    [idRel],
  )

// Origen: PUT /formatos/:id (contenido es jsonb desde la migración 001)
export const actualizarContenido = (idRel, contenido, x) =>
  x.one(`UPDATE rel_formato_asignacion SET contenido = $1::jsonb WHERE id_rel = $2 RETURNING *`, [JSON.stringify(contenido), idRel])

// Origen: POST /formatos/:id/enviar
export const marcarEnviado = (idRel, x) =>
  x.one(
    `UPDATE rel_formato_asignacion SET estatus = 'EN_REVISION', observaciones = NULL, fecha_envio = NOW()
      WHERE id_rel = $1 RETURNING *`,
    [idRel],
  )

// Origen: PUT /formatos/:id/revisar
export const revisar = (idRel, decision, observaciones, x) =>
  x.one(
    `UPDATE rel_formato_asignacion SET estatus = $1, observaciones = $2, fecha_revision = NOW()
      WHERE id_rel = $3 RETURNING *`,
    [decision, observaciones, idRel],
  )

export const contarActividadesDeParcial = async (idAsignacion, parcial, x = db) =>
  (await x.one(`SELECT COUNT(*)::int AS n FROM actividades WHERE id_asignacion = $1 AND parcial = $2`, [idAsignacion, parcial])).n

// Origen: GET /revision?estatus= (cola de revisión del Enlace)
export const colaRevision = (estatus, x = db) =>
  x.all(
    `SELECT r.id_rel, r.id_asignacion, r.parcial, r.estatus, r.estatus_evaluacion, r.fecha_envio, r.observaciones,
            f.clave, f.codigo, f.nombre, a.cuatrimestre
       FROM rel_formato_asignacion r
       JOIN cat_formato f USING (id_formatos)
       JOIN asignacion a USING (id_asignacion)
      WHERE r.estatus = $1
      ORDER BY r.fecha_envio NULLS LAST, r.id_rel`,
    [estatus],
  )
