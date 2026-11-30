import express from 'express'
import middlewares from '../middlewares/index.js'
import controllers from '../controladores/index.js'

const router = express.Router()

router.get('/', (_, res) => res.send('UTTEC-DUAL - Servicio Academy!'))

// Lo que academy entiende del JWT (rol, permisos, id_alumno). Las rutas del boceto se migran después.
router.get('/sesion', middlewares.verificaToken, controllers.sesion.obtener)

export default router
