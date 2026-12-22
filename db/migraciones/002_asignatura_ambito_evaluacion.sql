-- =====================================================================
-- 002 · Ámbito de evaluación de cada asignatura (IE / UE)
-- Base: DDL real + 001. Aprobado por Kevyn el 2026-11-30.
--
-- El Anexo C de la propuesta técnica marca cada asignatura de una competencia como IE (la evalúa la
-- Institución Educativa) o UE (la evalúa la Unidad Económica), y la §6 dice que el Mentor de UE evalúa
-- "únicamente los parciales y materias que le correspondan". El DDL real no guarda ese dato
-- (asignatura.ubicacion se usa como el cuatrimestre en que se cursa), así que se agrega una columna.
--
-- La columna queda NULL en las asignaturas existentes: el Enlace debe clasificarlas. Mientras sea NULL,
-- el Mentor de UE no podrá calificar esa asignatura (se trata como "no le corresponde").
-- No hay relleno automático a propósito: suponer UE dejaría al Mentor de UE calificar materias de la
-- Institución.
--
-- Idempotente y en una transacción: si algo falla no se aplica nada.
-- =====================================================================

BEGIN;

ALTER TABLE asignatura ADD COLUMN IF NOT EXISTS ambito_evaluacion varchar(2);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'asignatura_ambito_evaluacion_check') THEN
    ALTER TABLE asignatura
      ADD CONSTRAINT asignatura_ambito_evaluacion_check CHECK (ambito_evaluacion IN ('IE', 'UE'));
  END IF;
END $$;

COMMENT ON COLUMN asignatura.ambito_evaluacion IS
  'IE: la evalúa la Institución Educativa; UE: la evalúa la Unidad Económica (Anexo C de la propuesta técnica). NULL: sin clasificar.';

COMMIT;

-- Comprobación posterior: asignaturas que faltan por clasificar
--   SELECT id_asignatura, clave, nombre FROM asignatura WHERE ambito_evaluacion IS NULL ORDER BY clave;
