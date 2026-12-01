import { resolver } from '../funciones/personal/clientePersonal.js'

// Forma pública de una persona (la que producía personaDeFila en el boceto). El rol que agrega el
// resolver es para uso interno de academy y no se expone.
const publica = (p) => {
  if (!p) return null
  const { rol: _rol, ...resto } = p
  return resto
}

// Resuelve en una sola llamada a personal los nombres de alumnos (por id_persona) y de mentores (por
// id_personal_dual). Devuelve dos funciones de búsqueda.
export async function resolverNombres({ persona_ids = [], personal_dual_ids = [] }, idTrackingReq) {
  const vacio = !persona_ids.some((v) => v != null) && !personal_dual_ids.some((v) => v != null)
  const r = vacio ? { personas: {}, personal_dual: {} } : await resolver({ persona_ids, personal_dual_ids }, idTrackingReq)
  return {
    persona: (id) => publica(r.personas[id]),
    // Con grado académico y puesto: los formatos oficiales firman con "ING. NOMBRE" (personal_dual de personal)
    mentor: (id) => {
      const pd = r.personal_dual[id]
      return pd?.persona ? { ...publica(pd.persona), grado_academico: pd.grado_academico ?? null, puesto: pd.puesto ?? null } : null
    },
  }
}
