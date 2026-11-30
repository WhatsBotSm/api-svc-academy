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
| GET | `/auth/programas` | Público. Programas educativos activos (formulario de registro) |
| GET | `/alumno/perfil` | Alumno. Su perfil académico (404 si aún no lo crea) |
| POST | `/alumno/perfil` | Alumno. Crea su perfil: `{ id_programa, cuatrimestre_actual }`; la matrícula sale de personal |
| GET | `/enlace/alumnos` | Enlace + `personas:administrar`. Perfiles académicos con `id_persona`, programa y si está asignado |
| POST | `/enlace/alumnos` | Enlace + `personas:administrar`. Crea el perfil de una cuenta de alumno: `{ id_persona, id_programa, cuatrimestre_actual }` |
| GET | `/alumno/dashboard` | Alumno con perfil. Asignación activa (nombres de mentores desde personal), última solicitud, formatos y materias |
| GET | `/alumno/catalogo` | Alumno + `solicitudes:crear`. Empresas activas con iniciativas y su cupo libre |
| GET | `/alumno/solicitudes` | Alumno con perfil + `solicitudes:ver_propias` |
| POST | `/alumno/solicitudes` | Alumno con perfil + `solicitudes:crear`. `{ id_empresa, id_iniciativa_empresa?, notas? }`; una abierta a la vez |
| DELETE | `/alumno/solicitudes/:id` | Ídem. La cancela (no la borra) si es suya y sigue abierta |
| GET | `/enlace/dashboard` | Enlace + `dashboard:ver`. Indicadores del panel |
| GET | `/enlace/solicitudes?estatus=` | Enlace + `solicitudes:gestionar`. Con el nombre del alumno desde personal |
| PUT | `/enlace/solicitudes/:id` | Ídem. `{ estatus }`; reabrir no puede dejar al alumno con dos abiertas (409) |
| GET | `/enlace/alumnos-sin-asignar` | Enlace + `asignaciones:gestionar`. Alumnos activos sin asignación activa y la empresa que pidieron |
| GET | `/enlace/empresas` | Enlace + `catalogos:administrar`. Unidades económicas con sus iniciativas |
| POST / PUT | `/enlace/empresas`, `/enlace/empresas/:id` | Ídem. El PUT recalcula el cupo libre con las asignaciones activas |
| POST | `/enlace/empresas/:id/iniciativas` | Ídem |
| PUT / DELETE | `/enlace/iniciativas/:id` | Ídem. No se borra una iniciativa que ya tuvo asignaciones (409) |

### Una solicitud abierta por alumno

El boceto lo garantizaba con un índice único parcial que el DDL real **no tiene**. Como agregarlo es un cambio de
esquema (bloque B, pendiente de aprobación), academy lo garantiza en código: crear o reabrir una solicitud bloquea
primero la fila del alumno (`SELECT … FOR UPDATE`) dentro de la transacción. `probar-http` lo comprueba con 5
solicitudes simultáneas.

### Alta de alumnos entre servicios

La cuenta y los datos personales viven en personal; el perfil académico (programa, cuatrimestre, matrícula
copiada de `persona.id_externo`) vive aquí. Por eso el alta es en dos pasos:

1. Registro propio: `POST /auth/registro` (personal) y luego `POST /alumno/perfil` (academy) con el token recibido.
2. Alta por el Enlace: `POST /enlace/usuarios` (personal, devuelve `id_persona`) y luego `POST /enlace/alumnos` (academy).

Si el segundo paso falla, la cuenta queda sin perfil: el alumno ve 409 *Completa tu perfil académico* en las rutas
que lo necesitan y puede crearlo desde el front.

## Sesión (`verificaToken`)

- Verifica el JWT RS256 con la llave pública (`iss=api-svc-personal`, `aud=uttec-dual`).
- Pregunta a personal (`GET /internal/cuentas/:id`) si la cuenta sigue activa: si no existe o está desactivada
  responde 401. El **rol y los permisos** que valen son los vigentes en personal, no los del token.
  La respuesta se guarda `CACHE_CUENTA_MS` (30 s): una desactivación tarda como máximo eso en surtir efecto.
  Si personal no responde y no hay caché, 503 (nunca se acepta el token a ciegas).
- `req.user` = `{ id_cat_user, id_persona, rol, permisos, id_personal_dual, id_empresa, id_alumno }`.
- Si el rol es `ALUMNO`, busca su `id_alumno` por `id_persona`; es `null` si aún no tiene perfil académico.
  `requierePerfilAlumno` corta con 409 en ese caso. Si hubiera dos perfiles para la misma persona responde 409.

## clientePersonal

| Función | Llama a | Devuelve |
|---|---|---|
| `resolver({ persona_ids, personal_dual_ids })` | `POST /internal/personas/resolver` | `{ personas: {id: persona + rol}, personal_dual: {id: {..., persona}} }`; parte en lotes de 200 |
| `obtenerPersonalDual(id)` | `GET /internal/personal-dual/:id` | resumen o `null` |
| `listarPersonalDual({ tipo, id_empresa })` | `GET /internal/personal-dual` | resúmenes sin nombres |
| `estadoCuenta(id_cat_user)` | `GET /internal/cuentas/:id` | `{ id_cat_user, activo, rol, permisos }` o `null`; con caché |

Personal caído o lento → 503. Cualquier otra respuesta inesperada (p. ej. `INTERNAL_TOKEN` distinto) → 502.
Reenvía `idTrackingReq`.

## Pruebas

```bash
npm run probar:contrato   # contra personal corriendo: forma de /internal/* y modos de falla
PRUEBA_JWT_PRIVATE_KEY_PATH=../api-svc-personal/keys/jwt-private.pem npm run probar:http
```

`probar:http` levanta su propia instancia de academy (puerto `PRUEBA_PORT`, 4092) contra un personal **falso** para
controlar qué cuentas están activas, firma tokens con la llave **privada de desarrollo** de personal y crea/borra
alumnos de prueba (`id_persona` 900001–900003) en la BD del `.env`. No correrlo contra producción.
`probar:contrato` usa la cuenta `PRUEBA_ID_CAT_USER` (1 por defecto), que debe existir en personal.
