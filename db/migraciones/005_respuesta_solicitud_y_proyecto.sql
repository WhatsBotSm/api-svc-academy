-- =====================================================================
-- 005 · Respuesta de la unidad económica a la solicitud y nombre del proyecto capturado por el alumno
-- Base: DDL real + 001 a 004.
--
-- solicitud_interes: resultado de la entrevista con la unidad económica. Lo registra el Mentor de UE en su
--   vista de solicitudes o el Enlace cuando el alumno se lo notifica. El resultado es el estatus de la
--   solicitud (ACEPTADA / CANCELADA); aquí queda el motivo, cuándo y quién (cuenta de personal, sin FK).
-- asignacion.proyecto_alumno: nombre del proyecto cuando la asignación no tiene iniciativa.
--
-- Solo agrega columnas opcionales. Idempotente y en una transacción: si algo falla no se aplica nada.
-- =====================================================================

BEGIN;

ALTER TABLE solicitud_interes ADD COLUMN IF NOT EXISTS respuesta             text;
ALTER TABLE solicitud_interes ADD COLUMN IF NOT EXISTS fecha_respuesta       timestamptz;
ALTER TABLE solicitud_interes ADD COLUMN IF NOT EXISTS id_cat_user_respuesta int;
ALTER TABLE asignacion        ADD COLUMN IF NOT EXISTS proyecto_alumno       varchar(250);

COMMENT ON COLUMN solicitud_interes.respuesta IS 'Motivo o comentario de la unidad económica al aceptar o cancelar la solicitud.';
COMMENT ON COLUMN asignacion.proyecto_alumno IS 'Nombre del proyecto que captura el alumno cuando la asignación no tiene iniciativa.';

COMMIT;
