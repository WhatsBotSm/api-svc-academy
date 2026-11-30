import { db } from '../configuraciones/baseDatos.js'

export const activaDeAlumno = (idAlumno, x = db) =>
  x.one(`SELECT id_asignacion FROM asignacion WHERE id_alumno = $1 AND estatus = 'ACTIVA' LIMIT 1`, [idAlumno])

// Origen: listarAsignaciones() de asignaciones.js del boceto, sin los JOIN a persona/personal_dual: devuelve
// id_persona del alumno e ids de los mentores, y el servicio resuelve los nombres con personal.
// filtros.relacion limita a lo que el usuario puede ver (identidad + rol + relación, propuesta técnica §6).
export function listar({ relacion, estatus, idAsignacion } = {}, x = db) {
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
