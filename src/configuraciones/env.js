import 'dotenv/config'

const obligatorias = [
  'DB_HOST', 'DB_PORT', 'DB_USER', 'DB_PASSWORD', 'DB_NAME',
  'INTERNAL_TOKEN', 'JWT_PUBLIC_KEY_PATH', 'API_URL_PERSONAL',
]
const faltantes = obligatorias.filter((k) => !process.env[k])
if (faltantes.length) {
  throw new Error(`Faltan variables de entorno: ${faltantes.join(', ')}`)
}

export const env = {
  NODE_ENV: process.env.NODE_ENV ?? 'development',
  PORT: Number(process.env.PORT ?? 4002),
  BASE_API: process.env.BASE_API ?? '/api',
  NUM_REQ_MAX_API: Number(process.env.NUM_REQ_MAX_API ?? 100),
  DB: {
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
  },
  // Solo la llave PÚBLICA: academy verifica los JWT que emite api-svc-personal, nunca los firma.
  JWT_PUBLIC_KEY_PATH: process.env.JWT_PUBLIC_KEY_PATH,
  // Mismo token compartido para llamar a /internal de personal y para aceptar llamadas de docs.
  INTERNAL_TOKEN: process.env.INTERNAL_TOKEN,
  API_URL_PERSONAL: process.env.API_URL_PERSONAL.replace(/\/$/, ''),
  TIMEOUT_PERSONAL_MS: Number(process.env.TIMEOUT_PERSONAL_MS ?? 3000),
  // Cuánto se recuerda que una cuenta está activa: es lo que tarda en surtir efecto una desactivación.
  CACHE_CUENTA_MS: Number(process.env.CACHE_CUENTA_MS ?? 30000),
  CORS_ORIGIN: process.env.CORS_ORIGIN?.split(',') ?? true,
}
