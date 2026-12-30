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
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f db/migraciones/002_asignatura_ambito_evaluacion.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f db/migraciones/003_evaluacion_ingreso.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f db/migraciones/004_asignatura_evidencia.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f db/migraciones/005_respuesta_solicitud_y_proyecto.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f db/migraciones/006_contacto_empresa.sql
```

Cada archivo trae en su encabezado las consultas de comprobación que deben devolver 0 filas antes de aplicarlo.

| Migración | Qué hace |
|---|---|
| 001 | Bloque A: `contenido` a jsonb, defaults de estatus y UNIQUE de formatos por asignación |
| 002 | `asignatura.ambito_evaluacion` (`IE` / `UE`, Anexo C): quién evalúa cada asignatura. Las existentes quedan sin clasificar y el Enlace debe clasificarlas; mientras tanto el Mentor de UE no las califica |
| 003 | Tabla `evaluacion_ingreso`: las cinco evaluaciones de ingreso del alumno (psicométrico, inglés, entrevista, razonamiento lógico-matemático, recursos informáticos) que el Enlace califica con la escala 2020/2024 de `cat_escala`. Sin fila = pendiente; SE cuenta como registrada. Cualquier NA = no apto; con todas registradas el promedio debe alcanzar SA (2020) o R (2024). Un alumno no apto no puede pasar su solicitud a EN_PROCESO/ACEPTADA, ni enviar solicitudes, ni ser asignado (para aceptar o asignar debe ser apto). Tabla `bitacora_cambio_programa`: el alumno no cambia su plan; solo el Enlace, con razón obligatoria. **Aplicada en el servidor el 2026-12-22** |
| 004 | `asignatura.evidencia`: evidencia o producto de la asignatura, `PORTAFOLIO_EVIDENCIAS` o `REPORTE_TECNICO`. El reporte técnico solo se permite en el cuatrimestre 11 (versión 2020) o 10 (versión 2024); esa regla la valida el servicio. Las existentes quedan sin definir (NULL). **Aplicada en el servidor el 2026-12-22** |
| 005 | `solicitud_interes.respuesta`, `fecha_respuesta` e `id_cat_user_respuesta` (resultado de la entrevista con la unidad económica) y `asignacion.proyecto_alumno` (nombre del proyecto si no hay iniciativa) |
| 006 | Tabla `contacto_empresa`: responsable de cada unidad económica (admite también mentor académico, sin uso), capturado por el Mentor de UE en su perfil. No crean ni cambian cuentas |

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

## Datos iniciales (seeds)

Tres pasos, porque los datos cruzan servicios. Comparten `seed-map.json` (por omisión junto a los repos,
`~/Documents/REPOSITORIES/seed-map.json`; otra ruta con `SEED_MAP`). Todos son idempotentes y corren en una transacción.

| Paso | Dónde | Comando | Qué carga |
|---|---|---|---|
| 1 | academy | `npm run seed:1` | Formatos y escalas (si faltan) y el catálogo del Anexo C: 4 programas, 93 asignaturas con IE/UE y 14 competencias |
|   |         | `npm run seed:1 -- --demo` | Lo anterior más dos unidades económicas de demostración |
| 2 | personal | `DEMO_PASSWORD='…' npm run seed:2` | Cuentas de demo: 2 Mentores de UE, 1 Mentor Académico y 3 alumnos (`*.demo@uttec.test`) |
| 3 | academy | `npm run seed:3` | Perfiles de los alumnos, una solicitud abierta, las evaluaciones de ingreso y la solicitud aceptada de alumno1, y su asignación completa (mentores, materias del cuatrimestre siguiente, formatos). Si el programa no tiene materias en ese cuatrimestre, se lo pone a 4 de demostración |

- `db/seeds/anexo_c.json` es la transcripción del Anexo C de la propuesta técnica. **Es un borrador por validar con
  Control Escolar**: sus `advertencias`, las competencias con `revisar: true` (límite entre las competencias 2 y 3 de
  TI e Innovación Digital 2024) y las notas de cada asignatura dicen qué confirmar. Las claves de asignatura son
  provisionales y la Estadía (ámbito mixto IE/UE) no se carga: está en `pendientes`.
- Los pasos 2 y 3 se niegan a correr con `NODE_ENV=production`. La contraseña de las cuentas de demo nunca está en el
  código: sale de `DEMO_PASSWORD`.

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
| GET | `/alumno/catalogo` | Alumno + `solicitudes:crear`. Empresas activas con iniciativas y su cupo libre; vacío si ya tiene una asignación activa |
| GET | `/alumno/solicitudes` | Alumno con perfil + `solicitudes:ver_propias` |
| POST | `/alumno/solicitudes` | Alumno con perfil + `solicitudes:crear`. `{ id_empresa, id_iniciativa_empresa?, notas? }`; una abierta a la vez |
| DELETE | `/alumno/solicitudes/:id` | Ídem. La cancela (no la borra) si es suya y sigue abierta |
| GET | `/enlace/dashboard` | Enlace + `dashboard:ver`. Indicadores del panel |
| GET | `/enlace/solicitudes?estatus=` | Enlace + `solicitudes:gestionar`. Con el nombre del alumno desde personal |
| PUT | `/enlace/solicitudes/:id` | Ídem. `{ estatus }`; reabrir no puede dejar al alumno con dos abiertas (409) |
| PUT | `/enlace/solicitudes/:id/entrevista-ue` | Ídem. `{ acepta, respuesta? }`: resultado de la entrevista con la unidad económica que notifica el alumno. Deja la solicitud ACEPTADA o CANCELADA (con motivo obligatorio) |
| GET | `/mentor-ue/solicitudes?estatus=` | Rol MENTOR_UE. Solicitudes a su empresa de los alumnos que ya pasaron las evaluaciones de ingreso (APTO), más las ya respondidas |
| PUT | `/mentor-ue/solicitudes/:id` | Ídem. `{ acepta, respuesta? }`, igual que la entrevista; solo si sigue abierta (409) |
| PUT | `/asignaciones/:id/proyecto` | Alumno, la suya. `{ nombre_proyecto }`; solo si está activa y sin iniciativa (409) |
| GET | `/enlace/alumnos-sin-asignar` | Enlace + `asignaciones:gestionar`. Alumnos activos sin asignación activa, su solicitud vigente (abierta o aceptada), la empresa que pidieron y el dictamen de sus evaluaciones de ingreso (solo un APTO se asigna) |
| GET / POST / PUT | `/enlace/programas`, `/enlace/programas/:id` | Enlace + `catalogos:administrar`. Versión 2020 o 2024 (escalas de la propuesta técnica §9.5) |
| GET / POST / PUT | `/enlace/asignaturas?programa=`, `/enlace/asignaturas/:id` | Ídem. No se crean en programas inactivos |
| GET | `/mis-asignaciones` | JWT. Las asignaciones con las que el usuario tiene relación |
| GET | `/asignaciones/:id` | JWT + relación. Detalle: materias, formatos, puestos, escala, competencias, planeación y calificaciones |
| GET | `/formatos/:id`, `/formatos/:id/imprimible` | JWT + relación. El formato y todo lo que su página y su versión impresa necesitan |
| PUT | `/formatos/:id` | Alumno + `formatos:editar_propios`. `{ contenido }` (objeto JSON, máx. 64 KB); en BORRADOR o RECHAZADO y con la asignación ACTIVA |
| POST | `/formatos/:id/enviar` | Alumno + `formatos:enviar`. Pasa a EN_REVISION; el Ñ exige al menos una actividad del parcial |
| PUT | `/formatos/:id/revisar` | Enlace + `formatos:revisar`. `{ decision: ACEPTADO \| RECHAZADO, observaciones }` (obligatorias al rechazar) |
| GET | `/revision?estatus=` | Enlace + `formatos:revisar`. Cola de formatos (por omisión EN_REVISION) |
| GET | `/asignaciones/:id/actividades?parcial=` | JWT + relación. Actividades con su competencia, asignatura y ámbito IE/UE |
| POST / PUT / DELETE | `/asignaciones/:id/actividades`, `/actividades/:id` | Alumno + `actividades:gestionar_propias`. Solo con el Ñ del parcial en BORRADOR o RECHAZADO |
| POST / PUT / DELETE | `/asignaciones/:id/puestos`, `/puestos/:id` | Alumno + `puestos:gestionar_propios`. Solo con el formato M en BORRADOR o RECHAZADO |
| GET | `/asignaciones/:id/evaluacion/:parcial` | JWT + relación. Actividades por competencia y asignatura, con `la_evalua_el_mentor_ue` |
| PUT | `/actividades/:id/desempeno` | Mentor de UE a cargo + `evaluacion:calificar`. Solo asignaturas UE y con el reporte enviado |
| PUT | `/formatos/:id/retroalimentacion` | Ídem, formato Ñ sin cerrar |
| POST | `/formatos/:id/cerrar-evaluacion` | Ídem. En orden de parciales, con todas las actividades UE calificadas y retroalimentación |
| GET / PUT | `/asignaciones/:id/cierre-o` | GET con relación; PUT del Mentor de UE con los 3 parciales cerrados: calificación final de cada asignatura UE |
| GET / POST | `/enlace/competencias?programa=`, `/enlace/competencias` | Enlace + `catalogos:administrar`. `{ descripcion_competencia, ids_asignaturas, no_competencia? }`; sin número, toma el siguiente |
| PUT / DELETE | `/enlace/competencias/:id` | Ídem. No se quita una asignatura con actividades de alumnos ni se borra una competencia en uso (409) |
| GET / POST | `/enlace/planeacion?asignatura=`, `/enlace/planeacion` | Ídem. Temas por asignatura y parcial (1 a 3); el orden se asigna al final del parcial |
| PUT / DELETE | `/enlace/planeacion/:id` | Ídem |
| GET | `/enlace/asignaciones?estatus=` | Enlace + `asignaciones:gestionar`. Con nombres de alumno y mentores desde personal |
| POST | `/enlace/asignaciones` | Ídem. El Mentor de UE lo pone el servicio; valida cuatrimestre, duración y materias según el plan (ver *Asignaciones*). Crea la asignación, sus materias, los formatos K, L, M, O y Ñ ×3 parciales; exige que la empresa ya lo haya aceptado |
| PUT | `/enlace/asignaciones/:id/mentores` | Ídem. `{ id_personal_dual?, id_mentor_ue? }`, validados contra personal |
| PUT | `/enlace/asignaciones/:id/estatus` | Ídem. `ACTIVA`, `FINALIZADA` o `CANCELADA`; recalcula el cupo libre |
| GET | `/enlace/asignaciones/:id/bitacora` | Ídem. Historial de la asignación |
| GET | `/enlace/empresas` | Enlace + `catalogos:administrar`. Unidades económicas con sus iniciativas |
| POST | `/enlace/empresas` | Ídem. Solo el alta (razón social) para vincular al Mentor de UE; el resto lo captura la UE |
| PUT | `/enlace/empresas/:id/estatus` | Ídem. Activa o desactiva la unidad económica (`{ activo }`) |
| GET / PUT | `/mentor-ue/empresa` | Rol MENTOR_UE. Información de su propia unidad económica; el PUT recalcula el cupo libre. Cupo total de 0 a 10. `apoyos` es una lista de `TRANSPORTE`, `COMEDOR`, `ECONOMICO`, `OTRO` (con `apoyo_otro`) o solo `NINGUNO`, que deja el monto en null (N/A) |
| GET / PUT | `/mentor-ue/contactos` | Ídem. `{ responsable }`: `{ grado_academico, nombre_completo, telefono, correo }` o null. El nombre (con apellido) es obligatorio si se captura otro dato; teléfono de 10 dígitos; nombre y grado sin números |
| POST | `/mentor-ue/iniciativas` | Rol MENTOR_UE. Nueva iniciativa (proyecto) de su empresa |
| PUT / DELETE | `/mentor-ue/iniciativas/:id` | Rol MENTOR_UE, solo de su empresa. No se borra una iniciativa que ya tuvo asignaciones (409) |

### Formatos y relación con la asignación

- Toda ruta del expediente verifica la relación (propuesta técnica §6): el alumno ve lo suyo, cada mentor lo que tiene
  a cargo y el Enlace todo. Un mentor sin `id_personal_dual` no ve nada (nunca "todo").
- `cat_escala.valor` es numeric(5,2) en el DDL real y pg lo entrega como texto: se convierte a número al leerlo,
  si no el promedio de calificaciones sumaría cadenas.
- En el formato O el alumno no puede sobrescribir `calificaciones` ni `retroalimentacion_final` (las captura el Mentor
  de UE en el cierre). El boceto solo protegía las calificaciones.
- El alumno no edita ni envía formatos de una asignación que ya no está ACTIVA (nuevo).
- Envío y revisión bloquean la fila del formato (dos revisiones simultáneas no se pisan) y quedan en la bitácora.

### Evaluación del Mentor de UE

- **Solo asignaturas UE** (Anexo C y §6, migración 002): el Mentor de UE no califica actividades de asignaturas IE ni
  sin clasificar; no cuentan para "todas calificadas" ni para el cierre del formato O.
- **Parciales en orden** (§9.3): el parcial 2 se califica y se cierra con el 1 cerrado, y el 3 con el 2 (409 si no); además el alumno debe haber
  enviado el reporte de ese parcial. Un parcial cerrado no se
  vuelve a calificar ni cambia su retroalimentación.
- El formato O sugiere el nivel más cercano al promedio de los parciales; la calificación final la decide el Mentor.
- Calificar, cerrar, editar actividades y enviar el reporte bloquean la misma fila del formato, así que no se cruzan.
- Borrar una actividad conserva su bitácora: las entradas se desvinculan antes (en el boceto fallaba por la FK).
- Nada se edita ni se califica si la asignación no está ACTIVA; los puestos solo con el formato M editable.

### Competencias y planeación

- **Catálogo único** (propuesta técnica §9.4): solo el Enlace lo administra. Una competencia puede abarcar varias
  asignaturas: el Anexo C de la propuesta tiene competencias con muchas, y la §9.2 califica por asignatura. El boceto
  limitaba a 2.
- Para no cambiar evaluaciones en curso, no se quita una asignatura de una competencia si ya hay actividades de
  alumnos con esa combinación, ni se borra una competencia en uso.
- `no_competencia` es texto en el DDL real: el siguiente número se calcula con el mayor valor numérico (así "10" va
  después de "9") con el programa bloqueado, y la lista se ordena igual.
- El `orden` de los temas se asigna con la asignatura bloqueada, para que altas simultáneas no lo repitan.

### Asignaciones

- **Bloqueos**: alumno → empresa → iniciativa → asignación, siempre en ese orden, para que dos altas o cambios
  simultáneos no pasen el cupo, no dejen dos asignaciones activas al mismo alumno ni se interbloqueen.
- **Cupo libre**: se recalcula con las asignaciones activas en cada cambio (igual que el PUT de empresas), en lugar de
  sumar y restar.
- **Mentores**: se validan con `GET /internal/personal-dual/:id` antes de abrir la transacción: tipo correcto, cuenta
  activa y, el de UE, de la misma empresa.
- **Mentor de UE por defecto**: no se elige. El alta guarda el primero con cuenta activa de la unidad económica (409 si no
  tiene) y otro `id_mentor_ue` responde 400, también en el PUT de mentores.
- **Unidad económica**: solo se asigna a la que aceptó al alumno, es decir, su solicitud vigente debe estar ACEPTADA (409).
  La unidad económica ve y acepta la solicitud hasta que el alumno pasa las evaluaciones de ingreso (APTO).
- **Estancia**: cuatrimestre posterior al que cursa el alumno, materias solo de ese cuatrimestre (`ubicacion`) y duración
  de 3 a 5 cuatrimestres en la versión 2020 y de 3 a 7 en la 2024. Se guarda como "N cuatrimestres".
- **Bitácora** (`bitacora_asignacion`, propuesta técnica §6.1 y §13): alta, cambio de mentor y cambio de estatus,
  con el `id_cat_user` de quien lo hizo. Repetir un cambio sin efecto no agrega entradas.
- Cambios respecto al boceto: además de "una por cuatrimestre", ahora no se permite una segunda asignación activa,
  y una asignación CANCELADA ya no impide asignar de nuevo al alumno en ese cuatrimestre.
- Requiere el catálogo `cat_formato` con las claves K, L, M, N (Ñ) y O. Si falta, el alta responde 500 con un
  mensaje claro y no crea nada.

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
