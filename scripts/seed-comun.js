// Utilidades compartidas por los seeds de academy (pasos 1 y 3).
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

// seed-map.json lo comparten academy y personal: por omisión vive junto a los repos
// (~/Documents/REPOSITORIES/seed-map.json). SEED_MAP permite otra ruta. Está en el .gitignore de ambos.
export const RUTA_MAPA = path.resolve(process.env.SEED_MAP ?? path.join(RAIZ, '..', 'seed-map.json'))

export function leerMapa() {
  return fs.existsSync(RUTA_MAPA) ? JSON.parse(fs.readFileSync(RUTA_MAPA, 'utf8')) : {}
}

export function escribirMapa(parche) {
  const mapa = { ...leerMapa(), ...parche, actualizado: new Date().toISOString() }
  fs.writeFileSync(RUTA_MAPA, JSON.stringify(mapa, null, 2) + '\n', { mode: 0o600 })
  return mapa
}

// Los datos de demostración nunca se cargan en producción
export function exigirNoProduccion() {
  if (process.env.NODE_ENV === 'production') {
    console.error('Los datos de demostración no se cargan con NODE_ENV=production.')
    process.exit(1)
  }
}
