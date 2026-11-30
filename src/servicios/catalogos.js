import * as programasDao from '../dao/programas.js'

// GET /auth/programas (público: lo usa el formulario de registro)
export const listarProgramas = () => programasDao.listarActivos()
