-- =====================================================================
-- 003 · Evaluaciones de ingreso del alumno y bitácora de cambios de programa (Enlace de Educación Dual)
-- Base: DDL real + 001 + 002. Aplicada en el servidor el 2026-12-22 a petición del equipo.
--
-- Al revisar una solicitud de interés, el Enlace registra cinco evaluaciones del alumno:
--   PSICOMETRICO                    Examen psicométrico
--   INGLES                          Examen diagnóstico de lengua inglesa
--   ENTREVISTA                      Entrevista
--   RAZONAMIENTO_LOGICO_MATEMATICO  Examen diagnóstico de razonamiento lógico-matemático
--   RECURSOS_INFORMATICOS           Examen de manejo de recursos informáticos
--
-- Son del alumno, no de una solicitud: si cancela y solicita otra unidad económica, se conservan.
-- Una evaluación sin fila es PENDIENTE. La calificación es un nivel de cat_escala de la versión del
-- programa del alumno (2020: AU/DE/SA/NA/SE; 2024: E/A/B/R/NA); academy valida que coincida la versión.
-- SE (no la presentó) cuenta como registrada. El dictamen lo calcula academy: cualquier NA = no apto;
-- con todas registradas, el promedio debe alcanzar SA (plan 2020) o R (plan 2024).
-- id_cat_user_registro es la cuenta del Enlace en api-svc-personal: sin FK, porque cat_user es de personal.
--
-- Idempotente y en una transacción: si algo falla no se aplica nada.
-- =====================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS evaluacion_ingreso (
    id_evaluacion_ingreso  SERIAL PRIMARY KEY,
    id_alumno              INT NOT NULL REFERENCES alumno (id_alumno),
    tipo                   VARCHAR(40) NOT NULL,
    id_cat_escala          INT NOT NULL REFERENCES cat_escala (id_cat_escala),
    observaciones          TEXT,
    id_cat_user_registro   INT,
    fecha_registro         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    fecha_actualizacion    TIMESTAMPTZ,
    CONSTRAINT evaluacion_ingreso_tipo_check CHECK (tipo IN (
        'PSICOMETRICO', 'INGLES', 'ENTREVISTA', 'RAZONAMIENTO_LOGICO_MATEMATICO', 'RECURSOS_INFORMATICOS')),
    CONSTRAINT evaluacion_ingreso_alumno_tipo_key UNIQUE (id_alumno, tipo)
);

COMMENT ON TABLE evaluacion_ingreso IS
  'Evaluaciones de ingreso del alumno que registra el Enlace dual. Sin fila = PENDIENTE.';

-- El alumno no puede cambiar su plan de estudios: solo el Enlace, y debe dejar la razón.
-- Cada cambio de programa que hace el Enlace queda aquí (no se borra ni se edita).
CREATE TABLE IF NOT EXISTS bitacora_cambio_programa (
    id_bitacora_cambio_programa  SERIAL PRIMARY KEY,
    id_alumno                    INT NOT NULL REFERENCES alumno (id_alumno),
    id_programa_anterior         INT NOT NULL REFERENCES cat_programa_educativo (id_cat_programa_educativo),
    id_programa_nuevo            INT NOT NULL REFERENCES cat_programa_educativo (id_cat_programa_educativo),
    cuatrimestre_anterior        INT,
    cuatrimestre_nuevo           INT NOT NULL,
    razon                        TEXT NOT NULL CHECK (btrim(razon) <> ''),
    id_cat_user                  INT NOT NULL,
    fecha                        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS bitacora_cambio_programa_alumno_idx ON bitacora_cambio_programa (id_alumno, fecha DESC);

COMMENT ON TABLE bitacora_cambio_programa IS
  'Cambios de programa educativo (carrera/plan) de un alumno hechos por el Enlace dual, con la razón. id_cat_user es la cuenta del Enlace en personal.';

COMMIT;

-- Comprobación posterior
--   SELECT tipo, COUNT(*) FROM evaluacion_ingreso GROUP BY tipo;
