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
router.put('/alumno/perfil', ...alumno, middlewares.requierePermiso('perfil:editar'), controllers.alumno.actualizarPerfil)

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
// Cambio de programa educativo / plan del alumno: solo el Enlace, con razón obligatoria (bitácora, migración 003)
router.put('/enlace/alumnos/:id/programa', ...gestionPersonas, controllers.enlace.cambiarProgramaAlumno)
router.get('/enlace/alumnos/:id/cambios-programa', ...gestionPersonas, controllers.enlace.cambiosProgramaAlumno)

// Enlace dual: solicitudes de interés
router.get('/enlace/solicitudes', ...enlace, middlewares.requierePermiso('solicitudes:gestionar'), controllers.enlace.listarSolicitudes)
router.get('/enlace/solicitudes/:id', ...enlace, middlewares.requierePermiso('solicitudes:gestionar'), controllers.enlace.detalleSolicitud)
router.put('/enlace/solicitudes/:id', ...enlace, middlewares.requierePermiso('solicitudes:gestionar'), controllers.enlace.cambiarEstatusSolicitud)
router.put('/enlace/solicitudes/:id/entrevista-ue', ...enlace, middlewares.requierePermiso('solicitudes:gestionar'), controllers.enlace.registrarEntrevistaUe)

// Enlace dual: evaluaciones de ingreso del alumno (migración 003)
router.put('/enlace/alumnos/:id/evaluaciones-ingreso/:tipo', ...enlace, middlewares.requierePermiso('solicitudes:gestionar'), controllers.enlace.registrarEvaluacionIngreso)
router.delete('/enlace/alumnos/:id/evaluaciones-ingreso/:tipo', ...enlace, middlewares.requierePermiso('solicitudes:gestionar'), controllers.enlace.quitarEvaluacionIngreso)

// Enlace dual: unidades económicas. Las consulta, las da de alta (razón social) y las activa o desactiva;
// no crea ni modifica la información de la empresa ni sus iniciativas: eso solo lo hace la Unidad Económica.
router.get('/enlace/empresas', ...catalogos, controllers.enlace.listarEmpresas)
router.post('/enlace/empresas', ...catalogos, controllers.enlace.crearEmpresa)
router.put('/enlace/empresas/:id/estatus', ...catalogos, controllers.enlace.cambiarEstatusEmpresa)

// Unidad Económica (Mentor de UE): información de su empresa e iniciativas (proyectos), solo la propia
// (id_empresa del token). Sin permiso nuevo para no tener que actualizar las cuentas ya creadas.
const unidadEconomica = [middlewares.verificaToken, middlewares.requiereRol('MENTOR_UE')]
router.get('/mentor-ue/empresa', ...unidadEconomica, controllers.unidadEconomica.miEmpresa)
router.put('/mentor-ue/empresa', ...unidadEconomica, controllers.unidadEconomica.actualizarMiEmpresa)
router.get('/mentor-ue/contactos', ...unidadEconomica, controllers.unidadEconomica.misContactos)
router.put('/mentor-ue/contactos', ...unidadEconomica, controllers.unidadEconomica.actualizarContactos)
router.post('/mentor-ue/iniciativas', ...unidadEconomica, controllers.unidadEconomica.crearIniciativa)
router.put('/mentor-ue/iniciativas/:id', ...unidadEconomica, controllers.unidadEconomica.actualizarIniciativa)
router.delete('/mentor-ue/iniciativas/:id', ...unidadEconomica, controllers.unidadEconomica.eliminarIniciativa)
router.get('/mentor-ue/solicitudes', ...unidadEconomica, controllers.unidadEconomica.listarSolicitudes)
router.put('/mentor-ue/solicitudes/:id', ...unidadEconomica, controllers.unidadEconomica.responderSolicitud)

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
router.put('/asignaciones/:id/proyecto', ...conPerfil, middlewares.requierePermiso('formatos:editar_propios'), controllers.expediente.actualizarProyecto)

// Formatos K, L, M, Ñ y O
router.get('/formatos/:id', ...sesion, controllers.expediente.obtenerFormato)
router.get('/formatos/:id/imprimible', ...sesion, controllers.expediente.imprimible)
router.put('/formatos/:id', ...alumno, middlewares.requierePermiso('formatos:editar_propios'), controllers.expediente.editarFormato)
router.post('/formatos/:id/enviar', ...alumno, middlewares.requierePermiso('formatos:enviar'), controllers.expediente.enviarFormato)
router.put('/formatos/:id/revisar', ...enlace, middlewares.requierePermiso('formatos:revisar'), controllers.expediente.revisarFormato)
router.get('/revision', ...enlace, middlewares.requierePermiso('formatos:revisar'), controllers.expediente.colaRevision)

// Actividades del reporte Ñ y puestos del formato M (alumno)
const actividadesAlumno = [...alumno, middlewares.requierePermiso('actividades:gestionar_propias')]
const puestosAlumno = [...alumno, middlewares.requierePermiso('puestos:gestionar_propios')]
router.get('/asignaciones/:id/actividades', ...sesion, controllers.expediente.listarActividades)
router.post('/asignaciones/:id/actividades', ...actividadesAlumno, controllers.expediente.crearActividad)
router.put('/actividades/:id', ...actividadesAlumno, controllers.expediente.actualizarActividad)
router.delete('/actividades/:id', ...actividadesAlumno, controllers.expediente.eliminarActividad)
router.post('/asignaciones/:id/puestos', ...puestosAlumno, controllers.expediente.crearPuesto)
router.put('/puestos/:id', ...puestosAlumno, controllers.expediente.actualizarPuesto)
router.delete('/puestos/:id', ...puestosAlumno, controllers.expediente.eliminarPuesto)

// Evaluación por parcial y cierre del cuatrimestre (Mentor de UE; la consulta la ve quien tenga relación)
const mentorUe = [middlewares.verificaToken, middlewares.requiereRol('MENTOR_UE'), middlewares.requierePermiso('evaluacion:calificar')]
router.get('/asignaciones/:id/evaluacion/:parcial', ...sesion, controllers.expediente.evaluacionDeParcial)
router.put('/actividades/:id/desempeno', ...mentorUe, controllers.expediente.calificarActividad)
router.put('/formatos/:id/retroalimentacion', ...mentorUe, controllers.expediente.retroalimentar)
router.post('/formatos/:id/cerrar-evaluacion', ...mentorUe, controllers.expediente.cerrarParcial)
router.get('/asignaciones/:id/cierre-o', ...sesion, controllers.expediente.datosCierreO)
router.put('/asignaciones/:id/cierre-o', ...mentorUe, controllers.expediente.guardarCierreO)

export default router
