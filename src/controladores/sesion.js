import { describirSesion } from '../servicios/sesion.js'

export const obtener = (req, res) => res.json(describirSesion(req.user))
