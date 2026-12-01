import express from 'express'
import middlewares from '../middlewares/index.js'
import controllers from '../controladores/index.js'

const router = express.Router()

const alumno = [middlewares.verificaToken, middlewares.requiereRol('ALUMNO')]
const conPerfil = [middlewares.verificaToken, middlewares.requierePerfilAlumno] // rol ALUMNO y perfil académico creado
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

// Alumno: panel, catálogo de unidades económicas y solicitudes de interés (estas necesitan el perfil)
router.get('/alumno/dashboard', ...conPerfil, controllers.alumno.dashboard)
router.get('/alumno/catalogo', ...alumno, middlewares.requierePermiso('solicitudes:crear'), controllers.alumno.catalogo)
router.get('/alumno/solicitudes', ...conPerfil, middlewares.requierePermiso('solicitudes:ver_propias'), controllers.alumno.listarSolicitudes)
router.post('/alumno/solicitudes', ...conPerfil, middlewares.requierePermiso('solicitudes:crear'), controllers.alumno.crearSolicitud)
router.delete('/alumno/solicitudes/:id', ...conPerfil, middlewares.requierePermiso('solicitudes:crear'), controllers.alumno.cancelarSolicitud)

// Enlace dual: panel
router.get('/enlace/dashboard', ...enlace, middlewares.requierePermiso('dashboard:ver'), controllers.enlace.dashboard)

// Enlace dual: perfiles académicos de alumnos
router.get('/enlace/alumnos', ...gestionPersonas, controllers.enlace.listarAlumnos)
router.post('/enlace/alumnos', ...gestionPersonas, controllers.enlace.crearAlumno)
router.get('/enlace/alumnos-sin-asignar', ...enlace, middlewares.requierePermiso('asignaciones:gestionar'), controllers.enlace.alumnosSinAsignar)

// Enlace dual: solicitudes de interés
router.get('/enlace/solicitudes', ...enlace, middlewares.requierePermiso('solicitudes:gestionar'), controllers.enlace.listarSolicitudes)
router.put('/enlace/solicitudes/:id', ...enlace, middlewares.requierePermiso('solicitudes:gestionar'), controllers.enlace.cambiarEstatusSolicitud)

// Enlace dual: unidades económicas e iniciativas
router.get('/enlace/empresas', ...catalogos, controllers.enlace.listarEmpresas)
router.post('/enlace/empresas', ...catalogos, controllers.enlace.crearEmpresa)
router.put('/enlace/empresas/:id', ...catalogos, controllers.enlace.actualizarEmpresa)
router.post('/enlace/empresas/:id/iniciativas', ...catalogos, controllers.enlace.crearIniciativa)
router.put('/enlace/iniciativas/:id', ...catalogos, controllers.enlace.actualizarIniciativa)
router.delete('/enlace/iniciativas/:id', ...catalogos, controllers.enlace.eliminarIniciativa)

// Enlace dual: programas educativos y asignaturas
router.get('/enlace/programas', ...catalogos, controllers.catalogos.listarProgramas)
router.post('/enlace/programas', ...catalogos, controllers.catalogos.crearPrograma)
router.put('/enlace/programas/:id', ...catalogos, controllers.catalogos.actualizarPrograma)
router.get('/enlace/asignaturas', ...catalogos, controllers.catalogos.listarAsignaturas)
router.post('/enlace/asignaturas', ...catalogos, controllers.catalogos.crearAsignatura)
router.put('/enlace/asignaturas/:id', ...catalogos, controllers.catalogos.actualizarAsignatura)

// Enlace dual: catálogo central de competencias y planeación por asignatura y parcial
router.get('/enlace/competencias', ...catalogos, controllers.catalogos.listarCompetencias)
router.post('/enlace/competencias', ...catalogos, controllers.catalogos.crearCompetencia)
router.put('/enlace/competencias/:id', ...catalogos, controllers.catalogos.actualizarCompetencia)
router.delete('/enlace/competencias/:id', ...catalogos, controllers.catalogos.eliminarCompetencia)
router.get('/enlace/planeacion', ...catalogos, controllers.catalogos.listarTemas)
router.post('/enlace/planeacion', ...catalogos, controllers.catalogos.crearTema)
router.put('/enlace/planeacion/:id', ...catalogos, controllers.catalogos.actualizarTema)
router.delete('/enlace/planeacion/:id', ...catalogos, controllers.catalogos.eliminarTema)

// Enlace dual: asignaciones (con bitácora de cada cambio)
const gestionAsignaciones = [...enlace, middlewares.requierePermiso('asignaciones:gestionar')]
router.get('/enlace/asignaciones', ...gestionAsignaciones, controllers.enlace.listarAsignaciones)
router.post('/enlace/asignaciones', ...gestionAsignaciones, controllers.enlace.crearAsignacion)
router.put('/enlace/asignaciones/:id/mentores', ...gestionAsignaciones, controllers.enlace.cambiarMentores)
router.put('/enlace/asignaciones/:id/estatus', ...gestionAsignaciones, controllers.enlace.cambiarEstatusAsignacion)
router.get('/enlace/asignaciones/:id/bitacora', ...gestionAsignaciones, controllers.enlace.bitacoraAsignacion)

// Expediente de la asignación (los cuatro roles; cada ruta verifica la relación con la asignación)
const sesion = [middlewares.verificaToken]
router.get('/mis-asignaciones', ...sesion, controllers.expediente.misAsignaciones)
router.get('/asignaciones/:id', ...sesion, controllers.expediente.detalleAsignacion)

// Formatos K, L, M, Ñ y O
router.get('/formatos/:id', ...sesion, controllers.expediente.obtenerFormato)
router.get('/formatos/:id/imprimible', ...sesion, controllers.expediente.imprimible)
router.put('/formatos/:id', ...alumno, middlewares.requierePermiso('formatos:editar_propios'), controllers.expediente.editarFormato)
router.post('/formatos/:id/enviar', ...alumno, middlewares.requierePermiso('formatos:enviar'), controllers.expediente.enviarFormato)
router.put('/formatos/:id/revisar', ...enlace, middlewares.requierePermiso('formatos:revisar'), controllers.expediente.revisarFormato)
router.get('/revision', ...enlace, middlewares.requierePermiso('formatos:revisar'), controllers.expediente.colaRevision)

export default router
