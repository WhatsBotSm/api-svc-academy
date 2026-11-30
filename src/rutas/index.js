import express from 'express'
import middlewares from '../middlewares/index.js'
import controllers from '../controladores/index.js'

const router = express.Router()

const alumno = [middlewares.verificaToken, middlewares.requiereRol('ALUMNO')]
const enlace = [middlewares.verificaToken, middlewares.requiereRol('ENLACE_DUAL')]
const gestionPersonas = [...enlace, middlewares.requierePermiso('personas:administrar')]
const catalogos = [...enlace, middlewares.requierePermiso('catalogos:administrar')]

router.get('/', (_, res) => res.send('UTTEC-DUAL - Servicio Academy!'))

// Lo que academy entiende del JWT (rol, permisos, id_alumno)
router.get('/sesion', middlewares.verificaToken, controllers.sesion.obtener)

// Catálogo público para el formulario de registro (el gateway lo enruta aquí aunque empiece con /auth)
router.get('/auth/programas', controllers.catalogos.programas)

// Perfil académico del alumno
router.get('/alumno/perfil', ...alumno, controllers.alumno.obtenerPerfil)
router.post('/alumno/perfil', ...alumno, controllers.alumno.crearPerfil)

// Enlace dual: perfiles académicos de alumnos
router.get('/enlace/alumnos', ...gestionPersonas, controllers.enlace.listarAlumnos)
router.post('/enlace/alumnos', ...gestionPersonas, controllers.enlace.crearAlumno)

// Enlace dual: unidades económicas e iniciativas
router.get('/enlace/empresas', ...catalogos, controllers.enlace.listarEmpresas)
router.post('/enlace/empresas', ...catalogos, controllers.enlace.crearEmpresa)
router.put('/enlace/empresas/:id', ...catalogos, controllers.enlace.actualizarEmpresa)
router.post('/enlace/empresas/:id/iniciativas', ...catalogos, controllers.enlace.crearIniciativa)
router.put('/enlace/iniciativas/:id', ...catalogos, controllers.enlace.actualizarIniciativa)
router.delete('/enlace/iniciativas/:id', ...catalogos, controllers.enlace.eliminarIniciativa)

export default router
