import { db } from '../configuraciones/baseDatos.js'

export const ESTATUS_ABIERTOS = ['PENDIENTE', 'EN_PROCESO']

// Origen: GET /alumno/solicitudes del boceto
export const listarDeAlumno = (idAlumno, x = db) =>
  x.all(
    `SELECT s.*, e.razon_social AS empresa, i.nombre_proyecto
       FROM solicitud_interes s
       JOIN empresa e USING (id_empresa)
       LEFT JOIN iniciativa_empresa i USING (id_iniciativa_empresa)
      WHERE s.id_alumno = $1
      ORDER BY s.fecha_solicitud DESC, s.id_solicitud DESC`,
    [idAlumno],
  )

// Origen: la consulta de solicitud del GET /alumno/dashboard
export const ultimaDeAlumno = (idAlumno, x = db) =>
  x.one(
    `SELECT s.*, e.razon_social AS empresa FROM solicitud_interes s JOIN empresa e USING (id_empresa)
      WHERE s.id_alumno = $1 ORDER BY s.fecha_solicitud DESC, s.id_solicitud DESC LIMIT 1`,
    [idAlumno],
  )

// El DDL real no tiene el índice único parcial del boceto (una solicitud abierta por alumno). Mientras no
// se apruebe ese cambio de esquema, quien crea o reabre una solicitud bloquea antes la fila del alumno:
// dos peticiones simultáneas del mismo alumno se forman y la segunda ya ve la primera.
export const bloquearAlumno = (idAlumno, x) =>
  x.one(`SELECT id_alumno FROM alumno WHERE id_alumno = $1 FOR UPDATE`, [idAlumno])

export const otraAbierta = (idAlumno, excluirId, x = db) =>
  x.one(
    `SELECT id_solicitud FROM solicitud_interes
      WHERE id_alumno = $1 AND estatus = ANY($2) AND id_solicitud <> $3 LIMIT 1`,
    [idAlumno, ESTATUS_ABIERTOS, excluirId ?? 0],
  )

// Origen: POST /alumno/solicitudes. estatus queda en su default ('PENDIENTE', migración 001).
export const crear = ({ id_alumno, id_empresa, id_iniciativa_empresa, notas }, x = db) =>
  x.one(
    `INSERT INTO solicitud_interes (id_alumno, id_empresa, id_iniciativa_empresa, notas)
     VALUES ($1, $2, $3, $4) RETURNING *`,
    [id_alumno, id_empresa, id_iniciativa_empresa, notas],
  )

// Origen: DELETE /alumno/solicitudes/:id (solo la propia y solo si sigue abierta)
export const cancelarPropia = (id, idAlumno, x = db) =>
  x.one(
    `UPDATE solicitud_interes SET estatus = 'CANCELADA', fecha_actualizacion = NOW()
      WHERE id_solicitud = $1 AND id_alumno = $2 AND estatus = ANY($3) RETURNING *`,
    [id, idAlumno, ESTATUS_ABIERTOS],
  )

// Origen: GET /enlace/solicitudes. El nombre del alumno ya no viene de un JOIN a persona: se devuelve
// id_persona y el servicio lo resuelve con personal. Con idEmpresa, solo las de esa unidad económica.
export const listarTodas = ({ estatus = null, idEmpresa = null } = {}, x = db) =>
  x.all(
    `SELECT s.*, e.razon_social AS empresa, ini.nombre_proyecto, al.matricula, al.cuatrimestre_actual, al.id_persona,
            prog.nombre_carrera, prog.version
       FROM solicitud_interes s
       JOIN alumno al ON al.id_alumno = s.id_alumno
       JOIN empresa e ON e.id_empresa = s.id_empresa
       JOIN cat_programa_educativo prog ON prog.id_cat_programa_educativo = al.id_cat_programa_educativo
       LEFT JOIN iniciativa_empresa ini ON ini.id_iniciativa_empresa = s.id_iniciativa_empresa
      WHERE ($1::text IS NULL OR s.estatus = $1) AND ($2::int IS NULL OR s.id_empresa = $2)
      ORDER BY s.fecha_solicitud DESC, s.id_solicitud DESC`,
    [estatus, idEmpresa],
  )

// Origen: GET /enlace/solicitudes/:id (detalle con la unidad económica y la iniciativa)
export const detalle = (id, x = db) =>
  x.one(
    `SELECT s.*, al.id_persona,
            e.razon_social AS empresa, e.direccion AS empresa_direccion, e.telefono AS empresa_telefono,
            e.horarios AS empresa_horarios, e.apoyos AS empresa_apoyos,
            ini.nombre_proyecto, ini.descripcion AS iniciativa_descripcion
       FROM solicitud_interes s
       JOIN alumno al ON al.id_alumno = s.id_alumno
       JOIN empresa e ON e.id_empresa = s.id_empresa
       LEFT JOIN iniciativa_empresa ini ON ini.id_iniciativa_empresa = s.id_iniciativa_empresa
      WHERE s.id_solicitud = $1`,
    [id],
  )

// Solicitud más reciente que sigue viva (abierta o ya aceptada), la misma que ve el Enlace en alumnos sin asignar,
// con el nombre de la unidad económica
export const vigenteDeAlumno = (idAlumno, x = db) =>
  x.one(
    `SELECT s.id_solicitud, s.estatus, s.id_empresa, e.razon_social AS empresa
       FROM solicitud_interes s JOIN empresa e USING (id_empresa)
      WHERE s.id_alumno = $1 AND s.estatus IN ('PENDIENTE', 'EN_PROCESO', 'ACEPTADA')
      ORDER BY s.fecha_solicitud DESC, s.id_solicitud DESC LIMIT 1`,
    [idAlumno],
  )

export const buscarPorId = (id, x = db) =>
  x.one(`SELECT id_solicitud, id_alumno, id_empresa, estatus, fecha_respuesta FROM solicitud_interes WHERE id_solicitud = $1`, [id])

// Resultado de la entrevista con la unidad económica (migración 005)
export const responder = (id, { estatus, respuesta, id_cat_user }, x = db) =>
  x.one(
    `UPDATE solicitud_interes SET estatus = $1, respuesta = $2, id_cat_user_respuesta = $3,
            fecha_respuesta = NOW(), fecha_actualizacion = NOW()
      WHERE id_solicitud = $4 RETURNING *`,
    [estatus, respuesta, id_cat_user, id],
  )

// Origen: PUT /enlace/solicitudes/:id. Un cambio manual borra la respuesta: ya no corresponde al estatus.
export const actualizarEstatus = (id, estatus, x = db) =>
  x.one(
    `UPDATE solicitud_interes SET estatus = $1, fecha_actualizacion = NOW(), respuesta = NULL, fecha_respuesta = NULL,
            id_cat_user_respuesta = NULL
      WHERE id_solicitud = $2 RETURNING *`,
    [estatus, id],
  )

export const contarAbiertas = async (x = db) =>
  (await x.one(`SELECT COUNT(*)::int AS n FROM solicitud_interes WHERE estatus = ANY($1)`, [ESTATUS_ABIERTOS])).n
