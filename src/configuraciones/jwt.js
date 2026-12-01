import fs from 'node:fs'
import { env } from './env.js'

export const llavePublica = fs.readFileSync(env.JWT_PUBLIC_KEY_PATH)
export const algoritmo = 'RS256'
// Deben coincidir con los de api-svc-personal (src/configuraciones/jwt.js)
export const opcionesJwt = { issuer: 'api-svc-personal', audience: 'uttec-dual' }
