// Seed, paso 1 de 3 (academy): catálogos base. Idempotente: lo que ya existe no se duplica.
//   - Formatos K, L, M, Ñ, O y escalas de desempeño 2020/2024 (propuesta técnica §9.5), si faltan.
//   - Programas, asignaturas (con su ámbito IE/UE) y competencias del Anexo C (db/seeds/anexo_c.json).
//   - Con --demo, además, dos unidades económicas de demostración con iniciativas.
// Escribe los ids en seed-map.json para los pasos 2 (personal) y 3 (academy).
// Uso: npm run seed:1            (solo catálogos; sirve también para producción tras validar el Anexo C)
//      npm run seed:1 -- --demo  (catálogos + empresas de demostración)
import fs from 'node:fs'
import path from 'node:path'
import { db, pool } from '../src/configuraciones/baseDatos.js'
import { RAIZ, RUTA_MAPA, escribirMapa, exigirNoProduccion } from './seed-comun.js'

const DEMO = process.argv.includes('--demo')
if (DEMO) exigirNoProduccion()

const FORMATOS = [
  ['K', 'FOR-GSE-SAC-01-K', 'Plan de Formación de Educación Dual', 'ESTANCIA'],
  ['L', 'FOR-GSE-SAC-01-L', 'Plan de Rotación de Educación Dual', 'ESTANCIA'],
  ['M', 'FOR-GSE-SAC-01-M', 'Puesto de Aprendizaje de Educación Dual', 'CUATRIMESTRE'],
  ['N', 'FOR-GSE-SAC-01-Ñ', 'Reporte de Actividades del Estudiante de Educación Dual', 'PARCIAL'],
  ['O', 'FOR-GSE-SAC-01-O', 'Seguimiento y Evaluación del Estudiante de Educación Dual', 'CUATRIMESTRE'],
]
// Propuesta técnica §9.5. En 2024 el nivel más bajo es NA-0 (el boceto tenía "P Preformal").
const ESCALAS = [
  ['2020', 'AU', 'Autónomo', 10, 1], ['2020', 'DE', 'Destacado', 9, 2], ['2020', 'SA', 'Satisfactorio', 8, 3],
  ['2020', 'NA', 'No Acreditado', 7, 4], ['2020', 'SE', 'Sin Evaluación', 0, 5],
  ['2024', 'E', 'Estratégico', 10, 1], ['2024', 'A', 'Autónomo', 9, 2], ['2024', 'B', 'Básico', 8, 3],
  ['2024', 'R', 'Receptivo', 7, 4], ['2024', 'NA', 'No Acreditado', 0, 5],
]
const DIVISION_POR_CONFIRMAR = 'División de Tecnologías de la Información (por confirmar)'

const EMPRESAS_DEMO = [
  { razon_social: 'Soluciones Digitales Tecámac, S.A. de C.V. (demo)', direccion: 'Tecámac, Estado de México', telefono: '5550000001',
    cupo_total_alumno: 5, apoyos: 'Apoyo económico y transporte', horarios: 'Lunes a viernes, 9:00 a 15:00', monto: 3000,
    iniciativas: [{ nombre_proyecto: 'Sistema de inventarios en la nube', cupo_por_iniciativa: 2, duracion: '4 meses' },
      { nombre_proyecto: 'Portal de clientes', cupo_por_iniciativa: 2, duracion: '4 meses' }] },
  { razon_social: 'Redes y Seguridad del Valle, S.C. (demo)', direccion: 'Ojo de Agua, Tecámac', telefono: '5550000002',
    cupo_total_alumno: 3, apoyos: 'Comedor', horarios: 'Lunes a viernes, 8:00 a 14:00', monto: null,
    iniciativas: [{ nombre_proyecto: 'Monitoreo de la red corporativa', cupo_por_iniciativa: 3, duracion: '4 meses' }] },
]

const catalogo = JSON.parse(fs.readFileSync(path.join(RAIZ, 'db', 'seeds', 'anexo_c.json'), 'utf8'))
const cuenta = { formatos: 0, escalas: 0, programas: 0, asignaturas: 0, competencias: 0, empresas: 0 }

try {
  const mapa = await db.tx(async (t) => {
    // Formatos y escalas: por clave / (versión, código)
    for (const [clave, codigo, nombre, periodicidad] of FORMATOS) {
      const r = await t.query(
        `INSERT INTO cat_formato (clave, codigo, nombre, periodicidad) SELECT $1::varchar, $2::varchar, $3::varchar, $4::varchar
          WHERE NOT EXISTS (SELECT 1 FROM cat_formato WHERE clave = $1)`, [clave, codigo, nombre, periodicidad])
      cuenta.formatos += r.rowCount
    }
    for (const [version, codigo, nombre, valor, orden] of ESCALAS) {
      const r = await t.query(
        `INSERT INTO cat_escala ("version", codigo, nombre, valor, orden) SELECT $1::varchar, $2::varchar, $3::varchar, $4::numeric, $5::int
          WHERE NOT EXISTS (SELECT 1 FROM cat_escala WHERE "version" = $1 AND codigo = $2)`, [version, codigo, nombre, valor, orden])
      cuenta.escalas += r.rowCount
    }

    // Programas, asignaturas y competencias del Anexo C
    const programas = {}
    const asignaturas = {}
    for (const p of catalogo.programas) {
      let prog = await t.one(`SELECT id_cat_programa_educativo AS id FROM cat_programa_educativo WHERE nombre_carrera = $1 AND "version" = $2`, [p.nombre_carrera, p.version])
      if (!prog) {
        prog = await t.one(
          `INSERT INTO cat_programa_educativo (division, nombre_carrera, "version", activo) VALUES ($1, $2, $3, true)
           RETURNING id_cat_programa_educativo AS id`, [DIVISION_POR_CONFIRMAR, p.nombre_carrera, p.version])
        cuenta.programas++
      }
      programas[p.clave] = prog.id

      for (const c of p.competencias) {
        let comp = await t.one(`SELECT id_cat_competencia AS id FROM cat_competencia WHERE id_cat_programa_educativo = $1 AND no_competencia = $2`, [prog.id, c.no])
        if (!comp) {
          comp = await t.one(
            `INSERT INTO cat_competencia (no_competencia, descripcion_competencia, id_cat_programa_educativo) VALUES ($1, $2, $3)
             RETURNING id_cat_competencia AS id`, [c.no, c.descripcion, prog.id])
          cuenta.competencias++
        }
        for (const a of c.asignaturas) {
          if (!a.clave) continue // repetida dentro del programa: ya se cargó con su primera aparición
          let asig = await t.one(`SELECT id_asignatura AS id FROM asignatura WHERE id_cat_programa_educativo = $1 AND clave = $2`, [prog.id, a.clave])
          if (!asig) {
            asig = await t.one(
              `INSERT INTO asignatura (nombre, clave, descripcion, ambito_evaluacion, id_cat_programa_educativo)
               VALUES ($1, $2, $3, $4, $5) RETURNING id_asignatura AS id`, [a.nombre, a.clave, a.actividad, a.ambito_evaluacion, prog.id])
            cuenta.asignaturas++
          }
          asignaturas[a.clave] = asig.id
          await t.query(
            `INSERT INTO rel_competencia_asignatura (id_cat_competencia, id_asignatura) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [comp.id, asig.id])
        }
      }
    }

    // Empresas de demostración (solo con --demo), por razón social
    const empresas = {}
    if (DEMO) {
      for (const [i, e] of EMPRESAS_DEMO.entries()) {
        let emp = await t.one(`SELECT id_empresa AS id FROM empresa WHERE razon_social = $1`, [e.razon_social])
        if (!emp) {
          emp = await t.one(
            `INSERT INTO empresa (razon_social, direccion, telefono, cupo_total_alumno, apoyos, horarios, monto, cupo_actual, activo)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $4, true) RETURNING id_empresa AS id`,
            [e.razon_social, e.direccion, e.telefono, e.cupo_total_alumno, e.apoyos, e.horarios, e.monto])
          for (const ini of e.iniciativas) {
            await t.query(
              `INSERT INTO iniciativa_empresa (nombre_proyecto, cupo_por_iniciativa, duracion, id_empresa) VALUES ($1, $2, $3, $4)`,
              [ini.nombre_proyecto, ini.cupo_por_iniciativa, ini.duracion, emp.id])
          }
          cuenta.empresas++
        }
        empresas[`demo${i + 1}`] = emp.id
      }
    }
    return { programas, asignaturas, empresas }
  })

  escribirMapa({ paso1: { ...mapa, demo: DEMO } })
  console.log('Paso 1 listo. Nuevos:', JSON.stringify(cuenta))
  console.log(`Ids guardados en ${RUTA_MAPA}`)
  console.log('Recuerda: el Anexo C es un borrador por validar con Control Escolar (ver "advertencias" en db/seeds/anexo_c.json).')
} catch (e) {
  console.error('No se completó el paso 1 (no se cambió nada):', e.message)
  process.exitCode = 1
} finally {
  await pool.end()
}
