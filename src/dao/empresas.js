import { db } from '../configuraciones/baseDatos.js'

// Origen: GET /enlace/empresas del boceto
export const listar = (x = db) => x.all(`SELECT * FROM empresa ORDER BY razon_social`)
export const listarIniciativas = (x = db) => x.all(`SELECT * FROM iniciativa_empresa ORDER BY nombre_proyecto`)

export const existe = (id, x = db) => x.one(`SELECT id_empresa FROM empresa WHERE id_empresa = $1`, [id])
export const buscar = (id, x = db) => x.one(`SELECT * FROM empresa WHERE id_empresa = $1`, [id])
export const iniciativasDe = (idEmpresa, x = db) =>
  x.all(`SELECT * FROM iniciativa_empresa WHERE id_empresa = $1 ORDER BY nombre_proyecto`, [idEmpresa])

// PUT /enlace/empresas/:id/estatus
export const cambiarActivo = (id, activo, x = db) =>
  x.one(`UPDATE empresa SET activo = $1 WHERE id_empresa = $2 RETURNING *`, [activo, id])

// Origen: POST /enlace/empresas. Al crearla todo el cupo está libre (cupo_actual = cupo_total_alumno).
export const crear = (e, x = db) =>
  x.one(
    `INSERT INTO empresa (razon_social, direccion, telefono, cupo_total_alumno, apoyos, horarios, monto, cupo_actual, activo)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $4, COALESCE($8, true)) RETURNING *`,
    [e.razon_social, e.direccion, e.telefono, e.cupo_total_alumno, e.apoyos, e.horarios, e.monto, e.activo],
  )

// Origen: PUT /enlace/empresas/:id. Se llama dentro de una transacción después de bloquear(),
// para que una asignación simultánea no deje el cupo libre desfasado.
export const bloquear = (id, x) => x.one(`SELECT id_empresa FROM empresa WHERE id_empresa = $1 FOR UPDATE`, [id])

export const contarAsignacionesActivas = async (id, x = db) =>
  (await x.one(`SELECT COUNT(*)::int AS n FROM asignacion WHERE id_empresa = $1 AND estatus = 'ACTIVA'`, [id])).n

export const actualizar = (id, e, usados, x = db) =>
  x.one(
    `UPDATE empresa SET razon_social = $1, direccion = $2, telefono = $3, cupo_total_alumno = $4, apoyos = $5,
            horarios = $6, monto = $7, cupo_actual = GREATEST(0, $4::int - $10::int), activo = COALESCE($8, activo)
      WHERE id_empresa = $9 RETURNING *`,
    [e.razon_social, e.direccion, e.telefono, e.cupo_total_alumno, e.apoyos, e.horarios, e.monto, e.activo, id, usados],
  )

// Origen: POST /enlace/empresas/:id/iniciativas
export const crearIniciativa = (idEmpresa, i, x = db) =>
  x.one(
    `INSERT INTO iniciativa_empresa (nombre_proyecto, descripcion, cupo_por_iniciativa, objetivo_proyecto, duracion,
                                     fecha_inicio, fecha_fin, id_empresa)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
    [i.nombre_proyecto, i.descripcion, i.cupo_por_iniciativa, i.objetivo_proyecto, i.duracion, i.fecha_inicio, i.fecha_fin, idEmpresa],
  )

// PUT /mentor-ue/iniciativas/:id (solo iniciativas de la empresa del Mentor de UE)
export const actualizarIniciativa = (id, idEmpresa, i, x = db) =>
  x.one(
    `UPDATE iniciativa_empresa SET nombre_proyecto = $1, descripcion = $2, cupo_por_iniciativa = $3,
            objetivo_proyecto = $4, duracion = $5, fecha_inicio = $6, fecha_fin = $7
      WHERE id_iniciativa_empresa = $8 AND id_empresa = $9 RETURNING *`,
    [i.nombre_proyecto, i.descripcion, i.cupo_por_iniciativa, i.objetivo_proyecto, i.duracion, i.fecha_inicio, i.fecha_fin, id, idEmpresa],
  )

// DELETE /mentor-ue/iniciativas/:id. Solo se borra si nunca se usó en una asignación
// (el NOT EXISTS va en el mismo DELETE para no depender de una consulta previa).
export const eliminarIniciativaSinUso = (id, idEmpresa, x = db) =>
  x.one(
    `DELETE FROM iniciativa_empresa i WHERE i.id_iniciativa_empresa = $1 AND i.id_empresa = $2
        AND NOT EXISTS (SELECT 1 FROM asignacion a WHERE a.id_iniciativa_empresa = i.id_iniciativa_empresa)
     RETURNING id_iniciativa_empresa`,
    [id, idEmpresa],
  )

export const existeIniciativa = (id, idEmpresa, x = db) =>
  x.one(`SELECT id_iniciativa_empresa FROM iniciativa_empresa WHERE id_iniciativa_empresa = $1 AND id_empresa = $2`, [id, idEmpresa])

// Origen: GET /alumno/catalogo. Solo empresas activas.
export const listarActivas = (x = db) =>
  x.all(
    `SELECT id_empresa, razon_social, direccion, telefono, apoyos, horarios, monto, cupo_actual
       FROM empresa WHERE activo ORDER BY razon_social`,
  )

// El cupo libre de cada iniciativa descuenta sus asignaciones activas.
const INICIATIVAS_CON_CUPO = `
  SELECT i.*, (COALESCE(i.cupo_por_iniciativa, 0) - (SELECT COUNT(*) FROM asignacion a
           WHERE a.id_iniciativa_empresa = i.id_iniciativa_empresa AND a.estatus = 'ACTIVA'))::int AS cupo_disponible
    FROM iniciativa_empresa i`

export const listarIniciativasConCupo = (x = db) => x.all(`${INICIATIVAS_CON_CUPO} ORDER BY i.nombre_proyecto`)

export const iniciativaConCupo = (id, x = db) => x.one(`${INICIATIVAS_CON_CUPO} WHERE i.id_iniciativa_empresa = $1`, [id])

export const buscarActiva = (id, x = db) =>
  x.one(`SELECT id_empresa, razon_social, cupo_actual FROM empresa WHERE id_empresa = $1 AND activo`, [id])

export const contarConCupo = async (x = db) =>
  (await x.one(`SELECT COUNT(*)::int AS n FROM empresa WHERE activo AND cupo_actual > 0`)).n

// Contactos de la unidad económica (migración 006): MENTOR_ACADEMICO y RESPONSABLE
export const contactosDe = (id, x = db) =>
  x.all(`SELECT tipo, grado_academico, nombre_completo, telefono, correo FROM contacto_empresa WHERE id_empresa = $1`, [id])

export const guardarContacto = (id, tipo, c, x) =>
  x.query(
    `INSERT INTO contacto_empresa (id_empresa, tipo, grado_academico, nombre_completo, telefono, correo)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (id_empresa, tipo) DO UPDATE SET grado_academico = $3, nombre_completo = $4, telefono = $5, correo = $6,
            fecha_actualizacion = NOW()`,
    [id, tipo, c.grado_academico, c.nombre_completo, c.telefono, c.correo],
  )

export const borrarContacto = (id, tipo, x) => x.query(`DELETE FROM contacto_empresa WHERE id_empresa = $1 AND tipo = $2`, [id, tipo])
