// Cálculo de calificaciones (propuesta técnica §9.2: por parcial y por asignatura, no global por competencia).
// Funciones puras: reciben lo que ya se leyó de la BD.

export const PARCIALES = [1, 2, 3]

// Valor numérico de un código de la escala (p. ej. 'AU' → 10). La escala ya trae `valor` como número.
export const valorDe = (escala, codigo) => escala.find((e) => e.codigo === codigo)?.valor ?? null

export function promedio(valores) {
  if (!valores.length) return null
  return Math.round((valores.reduce((s, v) => s + v, 0) / valores.length) * 10) / 10
}

// Por parcial y asignatura: promedio de las actividades ya calificadas (misma salida que el boceto).
export function calificacionesPorParcial(actividades, escala, asignaturas) {
  const salida = {}
  for (const p of PARCIALES) {
    salida[p] = asignaturas.map((a) => {
      const acts = actividades.filter((x) => x.parcial === p && x.id_asignatura === a.id_asignatura)
      const calificadas = acts.filter((x) => x.desempeno)
      const prom = promedio(calificadas.map((x) => valorDe(escala, x.desempeno)).filter((v) => v !== null))
      return { id_asignatura: a.id_asignatura, clave: a.clave, nombre: a.nombre, actividades: acts.length, calificadas: calificadas.length, promedio: prom }
    })
  }
  return salida
}
