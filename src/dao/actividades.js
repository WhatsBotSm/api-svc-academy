import { db } from '../configuraciones/baseDatos.js'

// ---- Actividades (matriz del formato Ñ) y puestos (formato M). Origen: formatos.js del boceto. ----

export const buscar = (id, x = db) =>
  x.one(
    `SELECT ac.*, s.ambito_evaluacion FROM actividades ac LEFT JOIN asignatura s ON s.id_asignatura = ac.id_asignatura
      WHERE ac.id_actividades = $1`,
    [id],
  )

// El formato de una clave/parcial de la asignación, bloqueado: serializa al alumno que edita actividades o
// puestos con el Mentor que califica o cierra, y con el envío del propio formato.
export const bloquearFormato = (idAsignacion, clave, parcial, x) =>
  x.one(
    `SELECT r.*, f.clave, f.codigo FROM rel_formato_asignacion r JOIN cat_formato f USING (id_formatos)
      WHERE r.id_asignacion = $1 AND f.clave = $2 AND r.parcial = $3 FOR UPDATE OF r`,
    [idAsignacion, clave, parcial],
  )

// La competencia es del programa de la asignación, abarca esa asignatura y la asignatura es de la estancia
export const combinacionValida = (idAsignacion, idPrograma, idCompetencia, idAsignatura, x = db) =>
  x.one(
    `SELECT 1 FROM rel_competencia_asignatura r
       JOIN cat_competencia c USING (id_cat_competencia)
       JOIN rel_asignacion_asignatura ra ON ra.id_asignatura = r.id_asignatura AND ra.id_asignacion = $1
      WHERE r.id_cat_competencia = $3 AND r.id_asignatura = $4 AND c.id_cat_programa_educativo = $2`,
    [idAsignacion, idPrograma, idCompetencia, idAsignatura],
  )

export const crear = (a, idAsignacion, x) =>
  x.one(
    `INSERT INTO actividades (descripcion_actividad, entregable, horas_dedicacion, id_cat_competencia, id_asignacion, parcial, id_asignatura)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
    [a.descripcion_actividad, a.entregable, a.horas_dedicacion, a.id_cat_competencia, idAsignacion, a.parcial, a.id_asignatura],
  )

// Editar una actividad borra su calificación: el Mentor la vuelve a calificar con lo nuevo.
export const actualizar = (id, a, x) =>
  x.one(
    `UPDATE actividades SET descripcion_actividad = $1, entregable = $2, horas_dedicacion = $3, id_cat_competencia = $4,
            id_asignatura = $5, desempeno = NULL
      WHERE id_actividades = $6 RETURNING *`,
    [a.descripcion_actividad, a.entregable, a.horas_dedicacion, a.id_cat_competencia, a.id_asignatura, id],
  )

// bitacora_actividades.id_actividades es FK sin CASCADE: en el boceto, borrar una actividad que ya tenía bitácora
// fallaba. Se desvinculan sus entradas (se conserva el historial) y luego se borra.
export const eliminar = async (id, x) => {
  await x.query(`UPDATE bitacora_actividades SET id_actividades = NULL WHERE id_actividades = $1`, [id])
  await x.query(`DELETE FROM actividades WHERE id_actividades = $1`, [id])
}

export const registrarBitacora = (idCatUser, evento, descripcion, idActividad, x) =>
  x.query(
    `INSERT INTO bitacora_actividades (id_cat_user, evento, descripcion, id_actividades) VALUES ($1, $2, $3, $4)`,
    [idCatUser, evento, descripcion ?? null, idActividad ?? null],
  )

export const calificar = (id, desempeno, x) =>
  x.one(`UPDATE actividades SET desempeno = $1 WHERE id_actividades = $2 RETURNING *`, [desempeno, id])

// Actividades del parcial y cuántas de asignaturas UE siguen sin calificar
export const conteoParcial = (idAsignacion, parcial, x = db) =>
  x.one(
    `SELECT COUNT(*)::int AS total,
            COUNT(*) FILTER (WHERE s.ambito_evaluacion = 'UE')::int AS ue,
            COUNT(*) FILTER (WHERE s.ambito_evaluacion = 'UE' AND ac.desempeno IS NULL)::int AS ue_sin_calificar
       FROM actividades ac JOIN asignatura s ON s.id_asignatura = ac.id_asignatura
      WHERE ac.id_asignacion = $1 AND ac.parcial = $2`,
    [idAsignacion, parcial],
  )

// ---- Estado de la evaluación en rel_formato_asignacion ----

export const marcarEvaluacionEnCurso = (idRel, x) =>
  x.query(`UPDATE rel_formato_asignacion SET estatus_evaluacion = 'EN_REVISION' WHERE id_rel = $1 AND estatus_evaluacion = 'PENDIENTE'`, [idRel])

export const guardarRetroalimentacion = (idRel, retro, x) =>
  x.one(
    `UPDATE rel_formato_asignacion SET retroalimentacion = $1,
            estatus_evaluacion = CASE WHEN estatus_evaluacion = 'PENDIENTE' THEN 'EN_REVISION' ELSE estatus_evaluacion END
      WHERE id_rel = $2 RETURNING *`,
    [retro, idRel],
  )

export const cerrarEvaluacion = (idRel, x) =>
  x.one(`UPDATE rel_formato_asignacion SET estatus_evaluacion = 'EVALUADO', fecha_evaluacion = NOW() WHERE id_rel = $1 RETURNING *`, [idRel])

// Parciales anteriores que siguen sin cerrar (§9.3: se evalúan en orden)
export const parcialesAnterioresAbiertos = (idAsignacion, parcial, x) =>
  x.all(
    `SELECT r.parcial FROM rel_formato_asignacion r JOIN cat_formato f USING (id_formatos)
      WHERE r.id_asignacion = $1 AND f.clave = 'N' AND r.parcial < $2 AND r.estatus_evaluacion IS DISTINCT FROM 'EVALUADO'
      ORDER BY r.parcial`,
    [idAsignacion, parcial],
  )

export const formatosNyO = (idAsignacion, x = db) =>
  x.all(
    `SELECT r.*, f.clave FROM rel_formato_asignacion r JOIN cat_formato f USING (id_formatos)
      WHERE r.id_asignacion = $1 AND f.clave IN ('N', 'O') ORDER BY f.clave, r.parcial`,
    [idAsignacion],
  )

export const guardarCierreO = (idRel, datos, x) =>
  x.one(
    `UPDATE rel_formato_asignacion SET contenido = contenido || $1::jsonb, estatus_evaluacion = 'EVALUADO', fecha_evaluacion = NOW()
      WHERE id_rel = $2 RETURNING *`,
    [JSON.stringify(datos), idRel],
  )

// ---- Puestos de aprendizaje (formato M) ----

export const buscarPuesto = (id, x = db) => x.one(`SELECT * FROM puesto WHERE id_puesto = $1`, [id])

const COLUMNAS_PUESTO = ['nombre', 'cuatrimestre', 'periodo', 'objetivo', 'requerimientos', 'actividades',
  'conocimientos_teoricos', 'conocimientos_procedimentales', 'conocimientos_actitudinales']

export const crearPuesto = (p, idAsignacion, x) =>
  x.one(
    `INSERT INTO puesto (${COLUMNAS_PUESTO.join(', ')}, id_asignacion)
     VALUES (${COLUMNAS_PUESTO.map((_, i) => `$${i + 1}`).join(', ')}, $${COLUMNAS_PUESTO.length + 1}) RETURNING *`,
    [...COLUMNAS_PUESTO.map((k) => p[k]), idAsignacion],
  )

export const actualizarPuesto = (id, p, x) =>
  x.one(
    `UPDATE puesto SET ${COLUMNAS_PUESTO.map((k, i) => `${k} = $${i + 1}`).join(', ')}
      WHERE id_puesto = $${COLUMNAS_PUESTO.length + 1} RETURNING *`,
    [...COLUMNAS_PUESTO.map((k) => p[k]), id],
  )

export const eliminarPuesto = (id, x) => x.query(`DELETE FROM puesto WHERE id_puesto = $1`, [id])
