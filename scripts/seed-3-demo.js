// Seed, paso 3 de 3 (academy): datos académicos de demostración. Requiere los pasos 1 (con --demo) y 2.
// Idempotente: lo que ya existe se reutiliza.
//   - Perfil académico de los tres alumnos de demo (matrícula = la de su cuenta en personal).
//   - alumno2: una solicitud de interés abierta a la segunda empresa.
//   - alumno1: asignación activa en la primera empresa, con iniciativa, Mentor de UE, Mentor Académico y materias
//     IE y UE; se crea con la misma lógica que POST /enlace/asignaciones (formatos K, L, M, O y Ñ ×3, cupo, bitácora).
// No llama a personal: los mentores ya se validaron en el paso 2 (vienen de seed-map.json).
// Uso: npm run seed:3
import { db, pool } from '../src/configuraciones/baseDatos.js'
import * as alumnoDao from '../src/dao/alumno.js'
import * as asignacionesDao from '../src/dao/asignaciones.js'
import * as solicitudesDao from '../src/dao/solicitudes.js'
import { crearAsignacion } from '../src/servicios/asignaciones.js'
import { RUTA_MAPA, escribirMapa, exigirNoProduccion, leerMapa } from './seed-comun.js'

exigirNoProduccion()
const mapa = leerMapa()
const { paso1, paso2 } = mapa
if (!paso1?.demo || !paso2?.alumno1) {
  console.error(`Faltan los pasos 1 (con --demo) y 2 en ${RUTA_MAPA}.`)
  process.exit(1)
}
const SEED = { id_cat_user: null } // la bitácora registra "sin usuario" para lo que crea el seed

try {
  // Perfiles académicos
  const alumnos = {}
  for (const clave of ['alumno1', 'alumno2', 'alumno3']) {
    const a = paso2[clave]
    const idPrograma = paso1.programas[a.programa]
    if (!idPrograma) throw new Error(`El programa ${a.programa} no está en el paso 1`)
    const [existe] = await alumnoDao.buscarPorPersona(a.id_persona)
    alumnos[clave] = existe?.id_alumno ??
      (await alumnoDao.crear({ matricula: a.matricula, cuatrimestre: a.cuatrimestre, id_programa: idPrograma, id_persona: a.id_persona })).id_alumno
  }

  // Solicitud abierta de alumno2 a la segunda empresa
  await db.tx(async (t) => {
    await solicitudesDao.bloquearAlumno(alumnos.alumno2, t)
    if (!(await solicitudesDao.otraAbierta(alumnos.alumno2, null, t))) {
      await solicitudesDao.crear({ id_alumno: alumnos.alumno2, id_empresa: paso1.empresas.demo2, id_iniciativa_empresa: null, notas: 'Me interesa el área de redes (demo)' }, t)
    }
  })

  // Asignación de alumno1 en la primera empresa
  let asignacion = await asignacionesDao.activaDeAlumno(alumnos.alumno1)
  if (!asignacion) {
    const ini = await db.one(`SELECT id_iniciativa_empresa FROM iniciativa_empresa WHERE id_empresa = $1 ORDER BY id_iniciativa_empresa LIMIT 1`, [paso1.empresas.demo1])
    const materias = ['IDGS-07', 'IDGS-08', 'IDGS-09', 'IDGS-12'].map((c) => paso1.asignaturas[c]) // 1 IE y 3 UE
    asignacion = await crearAsignacion(SEED, {
      id_alumno: alumnos.alumno1, id_empresa: paso1.empresas.demo1, id_iniciativa_empresa: ini?.id_iniciativa_empresa ?? null,
      cuatrimestre: paso2.alumno1.cuatrimestre, duracion_estancia_dual: '4 meses', dias_asistencia: 'Lunes a viernes',
      horario: '9:00 a 15:00', ids_asignaturas: materias,
    })
    await db.tx(async (t) => {
      await asignacionesDao.actualizarMentor(asignacion.id_asignacion, 'id_mentor_ue', paso2.mentor_ue1.id_personal_dual, t)
      await asignacionesDao.actualizarMentor(asignacion.id_asignacion, 'id_personal_dual', paso2.mentor_academico.id_personal_dual, t)
      await asignacionesDao.registrarBitacora(asignacion.id_asignacion, null, 'MENTORES_ASIGNADOS', 'Mentores de demostración (seed)', t)
    })
  }

  escribirMapa({ paso3: { alumnos, asignacion: asignacion.id_asignacion } })
  console.log('Paso 3 listo.')
  console.log(`  alumno1.demo: asignación ${asignacion.id_asignacion} con mentores y formatos`)
  console.log('  alumno2.demo: solicitud de interés abierta')
  console.log('  alumno3.demo: perfil académico sin asignación')
} catch (e) {
  console.error('No se completó el paso 3:', e.message)
  process.exitCode = 1
} finally {
  await pool.end()
}
