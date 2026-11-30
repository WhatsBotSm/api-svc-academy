# api-svc-academy

Servicio de **información académica** de UTTEC-DUAL: alumnos, programas educativos, asignaturas, competencias,
empresas, solicitudes, asignaciones, actividades, evaluación y formatos.

No guarda cuentas ni datos personales: verifica los JWT que emite `api-svc-personal` con su llave pública y pide
nombres y contactos a `/internal/*` de personal.

Node.js 20+ · Express 5 · PostgreSQL · JWT RS256 (solo verificación)

> **Estado:** esqueleto. Las rutas del boceto (`enlace.js`, `formatos.js`, `alumno.js`, `asignaciones.js`) se migran
> en los siguientes pasos.

## Puesta en marcha

```bash
npm install
cp .env.example .env              # y llena las variables marcadas con (*)
mkdir -p keys && cp ../api-svc-personal/keys/jwt-public.pem keys/
npm run dev
```

Escucha en `PORT` (4002 por defecto) bajo `BASE_API` (`/api`).

## Base de datos

Las migraciones están en `db/migraciones/` y se aplican en orden, a mano, después de revisarlas:

```bash
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f db/migraciones/001_bloque_a_defaults_y_contenido.sql
```

Cada archivo trae en su encabezado las consultas de comprobación que deben devolver 0 filas antes de aplicarlo.

## Estructura

```
app.js                  Arranque de Express, idTrackingReq, log con datos sensibles ocultos
src/
  configuraciones/      env, pool de PostgreSQL, llave pública JWT
  rutas/ controladores/ servicios/ dao/
  middlewares/          verificaToken (+ id_alumno), permisos, x-internal-token, limitador, errores
  funciones/personal/   clientePersonal: /internal/* de api-svc-personal
db/migraciones/         Cambios al esquema, en orden
scripts/                Pruebas
```

## Rutas

| Método | Ruta | Acceso |
|---|---|---|
| GET | `/health` | Público (fuera de `BASE_API`) |
| GET | `/sesion` | JWT. Devuelve lo que academy entiende del token, incluido `id_alumno` |

## Sesión (`verificaToken`)

- Verifica el JWT RS256 con la llave pública (`iss=api-svc-personal`, `aud=uttec-dual`).
- `req.user` = `{ id_cat_user, id_persona, rol, permisos, id_personal_dual, id_empresa, id_alumno }`.
- Si el rol es `ALUMNO`, busca su `id_alumno` por `id_persona`; es `null` si aún no tiene perfil académico.
  `requierePerfilAlumno` corta con 409 en ese caso. Si hubiera dos perfiles para la misma persona responde 409.
- **Límite conocido:** academy no consulta `cat_user`, así que una cuenta desactivada en personal sigue entrando
  aquí hasta que su token vence (como máximo `JWT_EXPIRES` de personal; el refresh ya se le niega).

## clientePersonal

| Función | Llama a | Devuelve |
|---|---|---|
| `resolver({ persona_ids, personal_dual_ids })` | `POST /internal/personas/resolver` | `{ personas: {id: persona}, personal_dual: {id: {..., persona}} }`; parte en lotes de 200 |
| `obtenerPersonalDual(id)` | `GET /internal/personal-dual/:id` | resumen o `null` |
| `listarPersonalDual({ tipo, id_empresa })` | `GET /internal/personal-dual` | resúmenes sin nombres |

Personal caído o lento → 503. Cualquier otra respuesta inesperada (p. ej. `INTERNAL_TOKEN` distinto) → 502.
Reenvía `idTrackingReq`.

## Pruebas

```bash
npm run probar:contrato   # contra personal corriendo: forma de /internal/* y modos de falla
PRUEBA_URL=http://localhost:4002/api PRUEBA_JWT_PRIVATE_KEY_PATH=../api-svc-personal/keys/jwt-private.pem npm run probar:http
```

`probar:http` firma tokens con la llave **privada de desarrollo** de personal y crea/borra alumnos de prueba
(`id_persona` 900001–900003). No correrlo contra producción.
