import { db } from '../configuraciones/baseDatos.js'

// alumno.id_persona no es UNIQUE en el DDL real: se piden 2 filas para detectar duplicados.
export const buscarPorPersona = (idPersona, x = db) =>
  x.all(`SELECT id_alumno FROM alumno WHERE id_persona = $1 ORDER BY id_alumno LIMIT 2`, [idPersona])

const COLUMNAS_PERFIL = `
  al.id_alumno, al.id_persona, al.matricula, al.cuatrimestre_inicial, al.cuatrimestre_actual, al.estatus,
  al.id_cat_programa_educativo, prog.nombre_carrera, prog.version, prog.division,
  EXISTS (SELECT 1 FROM asignacion a WHERE a.id_alumno = al.id_alumno AND a.estatus = 'ACTIVA') AS asignado`

export const obtenerPerfil = (idAlumno, x = db) =>
  x.one(
    `SELECT ${COLUMNAS_PERFIL}
       FROM alumno al JOIN cat_programa_educativo prog USING (id_cat_programa_educativo)
      WHERE al.id_alumno = $1`,
    [idAlumno],
  )

// Origen: los LEFT JOIN a alumno/programa/asignacion que el GET /enlace/usuarios del boceto hacía
// sobre persona. Ahora el front cruza esta lista con la de personal por id_persona.
export const listar = (x = db) =>
  x.all(
    `SELECT ${COLUMNAS_PERFIL}
       FROM alumno al JOIN cat_programa_educativo prog USING (id_cat_programa_educativo)
      ORDER BY al.matricula`,
  )

// Origen: INSERT de alumno en POST /auth/registro y POST /enlace/usuarios del boceto.
// estatus queda en su default ('ACTIVO', migración 001).
export const crear = ({ matricula, cuatrimestre, id_programa, id_persona }, x = db) =>
  x.one(
    `INSERT INTO alumno (matricula, cuatrimestre_inicial, cuatrimestre_actual, id_cat_programa_educativo, id_persona)
     VALUES ($1, $2, $2, $3, $4) RETURNING id_alumno`,
    [matricula, cuatrimestre, id_programa, id_persona],
  )

// PUT /alumno/perfil: el alumno corrige su programa y su cuatrimestre actual (el inicial no cambia).
export const actualizarAcademico = (idAlumno, { id_programa, cuatrimestre_actual }, x = db) =>
  x.query(
    `UPDATE alumno SET id_cat_programa_educativo = $1, cuatrimestre_actual = $2 WHERE id_alumno = $3`,
    [id_programa, cuatrimestre_actual, idAlumno],
  )

// Bitácora de cambios de programa hechos por el Enlace (migración 003)
export const registrarCambioPrograma = (c, x = db) =>
  x.query(
    `INSERT INTO bitacora_cambio_programa
       (id_alumno, id_programa_anterior, id_programa_nuevo, cuatrimestre_anterior, cuatrimestre_nuevo, razon, id_cat_user)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [c.id_alumno, c.id_programa_anterior, c.id_programa_nuevo, c.cuatrimestre_anterior, c.cuatrimestre_nuevo, c.razon, c.id_cat_user],
  )

export const cambiosPrograma = (idAlumno, x = db) =>
  x.all(
    `SELECT b.id_bitacora_cambio_programa, b.fecha, b.razon, b.id_cat_user,
            b.cuatrimestre_anterior, b.cuatrimestre_nuevo,
            pa.nombre_carrera AS carrera_anterior, pa."version" AS version_anterior,
            pn.nombre_carrera AS carrera_nueva, pn."version" AS version_nueva
       FROM bitacora_cambio_programa b
       JOIN cat_programa_educativo pa ON pa.id_cat_programa_educativo = b.id_programa_anterior
       JOIN cat_programa_educativo pn ON pn.id_cat_programa_educativo = b.id_programa_nuevo
      WHERE b.id_alumno = $1
      ORDER BY b.fecha DESC, b.id_bitacora_cambio_programa DESC`,
    [idAlumno],
  )

const SIN_ASIGNACION_ACTIVA = `al.estatus = 'ACTIVO'
  AND NOT EXISTS (SELECT 1 FROM asignacion a WHERE a.id_alumno = al.id_alumno AND a.estatus = 'ACTIVA')`

// Origen: GET /enlace/alumnos-sin-asignar (alumnos activos sin asignación activa, con su solicitud más
// reciente que siga viva: abierta o ya aceptada, y la empresa que pidieron en ella)
export const listarSinAsignar = (x = db) =>
  x.all(
    `SELECT al.id_alumno, al.id_persona, al.matricula, al.cuatrimestre_actual, al.id_cat_programa_educativo,
            prog.nombre_carrera, prog.version, sol.id_solicitud, sol.estatus AS estatus_solicitud,
            sol.id_empresa AS empresa_solicitada
       FROM alumno al JOIN cat_programa_educativo prog USING (id_cat_programa_educativo)
       LEFT JOIN LATERAL (
              SELECT s.id_solicitud, s.estatus, s.id_empresa FROM solicitud_interes s
               WHERE s.id_alumno = al.id_alumno AND s.estatus IN ('PENDIENTE', 'EN_PROCESO', 'ACEPTADA')
               ORDER BY s.fecha_solicitud DESC, s.id_solicitud DESC LIMIT 1) sol ON true
      WHERE ${SIN_ASIGNACION_ACTIVA}
      ORDER BY al.matricula`,
  )

export const contarSinAsignar = async (x = db) =>
  (await x.one(`SELECT COUNT(*)::int AS n FROM alumno al WHERE ${SIN_ASIGNACION_ACTIVA}`)).n
