import { db } from '../configuraciones/baseDatos.js'

export const activaDeAlumno = (idAlumno, x = db) =>
  x.one(`SELECT id_asignacion FROM asignacion WHERE id_alumno = $1 AND estatus = 'ACTIVA' LIMIT 1`, [idAlumno])

// Origen: listarAsignaciones() de asignaciones.js del boceto, sin los JOIN a persona/personal_dual: devuelve
// id_persona del alumno e ids de los mentores, y el servicio resuelve los nombres con personal.
// filtros.relacion limita a lo que el usuario puede ver (identidad + rol + relación, propuesta técnica §6).
export function listar({ relacion, estatus, idAsignacion, idsAsignacion } = {}, x = db) {
  const where = []
  const params = []
  const agregar = (sql, valor) => {
    params.push(valor)
    where.push(sql.replace('?', `$${params.length}`))
  }
  // Se filtra por la llave aunque su valor sea null (= ninguna fila): un mentor sin id_personal_dual
  // no debe ver todas las asignaciones.
  if (relacion && 'id_alumno' in relacion) agregar('a.id_alumno = ?', relacion.id_alumno)
  if (relacion && 'id_mentor_ue' in relacion) agregar('a.id_mentor_ue = ?', relacion.id_mentor_ue)
  if (relacion && 'id_mentor_academico' in relacion) agregar('a.id_personal_dual = ?', relacion.id_mentor_academico)
  if (estatus) agregar('a.estatus = ?', estatus)
  if (idAsignacion) agregar('a.id_asignacion = ?', idAsignacion)
  if (idsAsignacion) agregar('a.id_asignacion = ANY(?::int[])', idsAsignacion)
  return x.all(
    `SELECT a.*, al.matricula, al.cuatrimestre_actual, al.id_persona AS id_persona_alumno, e.razon_social AS empresa,
            prog.nombre_carrera, prog.version, ini.nombre_proyecto,
            (SELECT COUNT(*)::int FROM rel_formato_asignacion r JOIN cat_formato f ON f.id_formatos = r.id_formatos
              WHERE r.id_asignacion = a.id_asignacion AND f.clave = 'N'
                AND r.estatus_evaluacion IS DISTINCT FROM 'EVALUADO') AS parciales_pendientes,
            (SELECT COUNT(*)::int FROM rel_formato_asignacion r
              WHERE r.id_asignacion = a.id_asignacion AND r.estatus = 'EN_REVISION') AS formatos_en_revision
       FROM asignacion a
       JOIN alumno al ON al.id_alumno = a.id_alumno
       JOIN empresa e ON e.id_empresa = a.id_empresa
       JOIN cat_programa_educativo prog ON prog.id_cat_programa_educativo = a.id_cat_programa_educativo
       LEFT JOIN iniciativa_empresa ini ON ini.id_iniciativa_empresa = a.id_iniciativa_empresa
      ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
      ORDER BY a.fecha_asignacion DESC, a.id_asignacion DESC`,
    params,
  )
}

// Origen: los formatos y materias del GET /alumno/dashboard
export const formatosDe = (idAsignacion, x = db) =>
  x.all(
    `SELECT r.id_rel, r.parcial, r.estatus, r.estatus_evaluacion, f.clave, f.codigo, f.nombre
       FROM rel_formato_asignacion r JOIN cat_formato f USING (id_formatos)
      WHERE r.id_asignacion = $1 ORDER BY f.clave, r.parcial`,
    [idAsignacion],
  )

export const contarMaterias = async (idAsignacion, x = db) =>
  (await x.one(`SELECT COUNT(*)::int AS n FROM rel_asignacion_asignatura WHERE id_asignacion = $1`, [idAsignacion])).n

// Origen: GET /enlace/dashboard
export async function indicadoresEnlace(x = db) {
  const [revision, evals] = await Promise.all([
    x.one(`SELECT COUNT(*)::int AS n FROM rel_formato_asignacion WHERE estatus = 'EN_REVISION'`),
    x.one(
      `SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE r.estatus_evaluacion = 'EVALUADO')::int AS evaluadas
         FROM rel_formato_asignacion r
         JOIN cat_formato f ON f.id_formatos = r.id_formatos
         JOIN asignacion a ON a.id_asignacion = r.id_asignacion
        WHERE f.clave = 'N' AND a.estatus = 'ACTIVA'`,
    ),
  ])
  return { formatos_en_revision: revision.n, evaluaciones_total: evals.total, evaluaciones_completadas: evals.evaluadas }
}

// ---- Alta y cambios de asignaciones (Enlace). Todas reciben el cliente de la transacción. ----
// Orden de bloqueo en todo el servicio: alumno → empresa → iniciativa → asignación, para no provocar
// interbloqueos entre altas y cambios de estatus simultáneos.

export const bloquearAlumno = (idAlumno, x) =>
  x.one(
    `SELECT al.id_alumno, al.id_cat_programa_educativo, al.estatus, al.cuatrimestre_actual, prog.version
       FROM alumno al JOIN cat_programa_educativo prog USING (id_cat_programa_educativo)
      WHERE al.id_alumno = $1 FOR UPDATE OF al`,
    [idAlumno],
  )

export const bloquearEmpresa = (idEmpresa, x) =>
  x.one(`SELECT id_empresa, activo, cupo_actual FROM empresa WHERE id_empresa = $1 FOR UPDATE`, [idEmpresa])

export const bloquearIniciativa = (id, x) =>
  x.one(`SELECT id_iniciativa_empresa, id_empresa, cupo_por_iniciativa FROM iniciativa_empresa WHERE id_iniciativa_empresa = $1 FOR UPDATE`, [id])

export const contarActivasDeIniciativa = async (id, x) =>
  (await x.one(`SELECT COUNT(*)::int AS n FROM asignacion WHERE id_iniciativa_empresa = $1 AND estatus = 'ACTIVA'`, [id])).n

export const buscar = (id, x = db) => x.one(`SELECT * FROM asignacion WHERE id_asignacion = $1`, [id])
export const bloquear = (id, x) => x.one(`SELECT * FROM asignacion WHERE id_asignacion = $1 FOR UPDATE`, [id])

// Una asignación no cancelada del alumno en ese cuatrimestre
export const vigenteEnCuatrimestre = (idAlumno, cuatrimestre, x) =>
  x.one(`SELECT id_asignacion FROM asignacion WHERE id_alumno = $1 AND cuatrimestre = $2 AND estatus <> 'CANCELADA' LIMIT 1`, [idAlumno, cuatrimestre])

export const otraActivaDeAlumno = (idAlumno, excluirId, x) =>
  x.one(`SELECT id_asignacion FROM asignacion WHERE id_alumno = $1 AND estatus = 'ACTIVA' AND id_asignacion <> $2 LIMIT 1`, [idAlumno, excluirId])

// Origen: INSERT de crearAsignacion() del boceto. estatus queda en su default ('ACTIVA', migración 001).
export const crear = (a, idPrograma, x) =>
  x.one(
    `INSERT INTO asignacion (id_alumno, id_empresa, id_personal_dual, id_mentor_ue, id_iniciativa_empresa,
        id_cat_programa_educativo, duracion_estancia_dual, cuatrimestre, dias_asistencia, horario)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING *`,
    [a.id_alumno, a.id_empresa, a.id_personal_dual, a.id_mentor_ue, a.id_iniciativa_empresa, idPrograma,
      a.duracion_estancia_dual, a.cuatrimestre, a.dias_asistencia, a.horario],
  )

export const agregarAsignaturas = (idAsignacion, ids, x) =>
  x.query(
    `INSERT INTO rel_asignacion_asignatura (id_asignacion, id_asignatura) SELECT $1, unnest($2::int[])`,
    [idAsignacion, ids],
  )

export const catalogoFormatos = (x) => x.all(`SELECT id_formatos, clave FROM cat_formato`)

// K, L, M y O una vez (parcial 0) y Ñ (clave 'N') por cada uno de los 3 parciales. Los estatus quedan en sus
// defaults (BORRADOR / PENDIENTE, migración 001); rel_formato_asignacion_unico evita duplicados.
export const crearFormatos = (idAsignacion, x) =>
  x.query(
    `INSERT INTO rel_formato_asignacion (id_asignacion, id_formatos, parcial)
     SELECT $1, f.id_formatos, p.parcial
       FROM cat_formato f
       CROSS JOIN LATERAL unnest(CASE WHEN f.clave = 'N' THEN ARRAY[1, 2, 3] ELSE ARRAY[0] END) AS p(parcial)
     ON CONFLICT DO NOTHING`,
    [idAsignacion],
  )

// Si el alumno ha tenido alguna asignación (con cualquier estatus) en esa empresa
export const tuvoEnEmpresa = async (idAlumno, idEmpresa, x = db) =>
  !!(await x.one(`SELECT 1 FROM asignacion WHERE id_alumno = $1 AND id_empresa = $2 LIMIT 1`, [idAlumno, idEmpresa]))

// Nombre del proyecto capturado por el alumno (migración 005)
export const actualizarProyecto = (id, nombre, x) =>
  x.query(`UPDATE asignacion SET proyecto_alumno = $1 WHERE id_asignacion = $2`, [nombre, id])

// El cupo libre siempre se recalcula con las asignaciones activas (igual que el PUT de empresas),
// en lugar de sumar y restar, para que no se desfase.
export const recalcularCupo = (idEmpresa, x) =>
  x.query(
    `UPDATE empresa SET cupo_actual = GREATEST(0, COALESCE(cupo_total_alumno, 0) -
            (SELECT COUNT(*) FROM asignacion WHERE id_empresa = $1 AND estatus = 'ACTIVA'))
      WHERE id_empresa = $1`,
    [idEmpresa],
  )

export const actualizarMentor = (id, columna, idPersonalDual, x) =>
  x.query(`UPDATE asignacion SET ${columna === 'id_mentor_ue' ? 'id_mentor_ue' : 'id_personal_dual'} = $1 WHERE id_asignacion = $2`, [idPersonalDual, id])

export const actualizarEstatus = (id, estatus, x) =>
  x.one(`UPDATE asignacion SET estatus = $1 WHERE id_asignacion = $2 RETURNING *`, [estatus, id])

// Bitácora de operaciones críticas (propuesta técnica §6.1 y §13: auditoría de asignación y cambios de estado)
export const registrarBitacora = (idAsignacion, idCatUser, evento, descripcion, x) =>
  x.query(
    `INSERT INTO bitacora_asignacion (evento, descripcion, id_cat_user, id_asignacion) VALUES ($1, $2, $3, $4)`,
    [evento, descripcion ?? null, idCatUser, idAsignacion],
  )

export const bitacoraDe = (idAsignacion, x = db) =>
  x.all(`SELECT * FROM bitacora_asignacion WHERE id_asignacion = $1 ORDER BY fecha, id_bitacora_asignacion`, [idAsignacion])
