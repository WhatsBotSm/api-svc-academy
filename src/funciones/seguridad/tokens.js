import jwt from 'jsonwebtoken'
import { llavePublica, algoritmo, opcionesJwt } from '../../configuraciones/jwt.js'

// Lanza si el token no es válido, expiró o no lo emitió api-svc-personal.
export const verificarToken = (token) =>
  jwt.verify(token, llavePublica, { algorithms: [algoritmo], ...opcionesJwt })
