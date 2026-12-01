import { verificaToken, requierePerfilAlumno } from './verificaToken.js'
import { verificaInternalToken } from './verificaInternalToken.js'
import { requierePermiso, requiereRol } from './permisos.js'
import { limitadorGeneral } from './limitadores.js'
import { noEncontrado, manejadorErrores } from './errores.js'

export default {
  verificaToken, requierePerfilAlumno, verificaInternalToken, requierePermiso, requiereRol,
  limitadorGeneral, noEncontrado, manejadorErrores,
}
