-- =====================================================================
-- 004 · Evidencia o producto de cada asignatura
-- Base: DDL real + 001..003. Aplicada en el servidor el 2026-12-22.
--
-- El Enlace indica qué entrega el alumno en cada asignatura:
--   PORTAFOLIO_EVIDENCIAS  Portafolio de evidencias (cualquier cuatrimestre)
--   REPORTE_TECNICO        Reporte técnico: solo en el último cuatrimestre del plan
--                          (11º en la versión 2020, 10º en la versión 2024)
-- La regla del cuatrimestre depende de la versión del programa, que vive en otra tabla, así que la
-- valida el servicio (validaciones/catalogos.js); aquí solo se restringen los valores.
--
-- La columna queda NULL en las asignaturas existentes (sin evidencia definida).
-- Idempotente y en una transacción: si algo falla no se aplica nada.
-- =====================================================================

BEGIN;

ALTER TABLE asignatura ADD COLUMN IF NOT EXISTS evidencia varchar(30);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'asignatura_evidencia_check') THEN
    ALTER TABLE asignatura
      ADD CONSTRAINT asignatura_evidencia_check CHECK (evidencia IN ('PORTAFOLIO_EVIDENCIAS', 'REPORTE_TECNICO'));
  END IF;
END $$;

COMMENT ON COLUMN asignatura.evidencia IS
  'Evidencia o producto: PORTAFOLIO_EVIDENCIAS o REPORTE_TECNICO (este solo en el cuatrimestre 11 de la versión 2020 y 10 de la 2024). NULL: sin definir.';

COMMIT;
