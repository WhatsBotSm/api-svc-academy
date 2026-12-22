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

const SIN_ASIGNACION_ACTIVA = `al.estatus = 'ACTIVO'
  AND NOT EXISTS (SELECT 1 FROM asignacion a WHERE a.id_alumno = al.id_alumno AND a.estatus = 'ACTIVA')`

// Origen: GET /enlace/alumnos-sin-asignar (alumnos activos sin asignación activa y la empresa que pidieron)
export const listarSinAsignar = (x = db) =>
  x.all(
    `SELECT al.id_alumno, al.id_persona, al.matricula, al.cuatrimestre_actual, al.id_cat_programa_educativo,
            prog.nombre_carrera, prog.version,
            (SELECT s.id_empresa FROM solicitud_interes s
              WHERE s.id_alumno = al.id_alumno AND s.estatus IN ('PENDIENTE', 'EN_PROCESO')
              ORDER BY s.fecha_solicitud DESC LIMIT 1) AS empresa_solicitada
       FROM alumno al JOIN cat_programa_educativo prog USING (id_cat_programa_educativo)
      WHERE ${SIN_ASIGNACION_ACTIVA}
      ORDER BY al.matricula`,
  )

export const contarSinAsignar = async (x = db) =>
  (await x.one(`SELECT COUNT(*)::int AS n FROM alumno al WHERE ${SIN_ASIGNACION_ACTIVA}`)).n
