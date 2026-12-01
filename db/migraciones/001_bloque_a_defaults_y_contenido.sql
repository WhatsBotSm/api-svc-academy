-- =====================================================================
-- 001 · Bloque A: ajustes que el código migrado del boceto necesita para funcionar
-- Base: DDL real (PostgreSQL 18). Aprobado por Kevyn el 2026-11-30.
--
-- A1  rel_formato_asignacion.contenido: text -> jsonb NOT NULL DEFAULT '{}'
--     (el código hace `contenido || $1::jsonb` y lee contenido.calificaciones)
-- A2  asignacion.estatus DEFAULT 'ACTIVA'
-- A3  DEFAULTs de estatus en rel_formato_asignacion, solicitud_interes y alumno; parcial DEFAULT 0
-- A4  UNIQUE (id_asignacion, id_formatos, parcial) para el ON CONFLICT DO NOTHING de crearFormatosAsignacion
--
-- Incluye el relleno de filas existentes con NULL (secciones "Datos"): sin él, esas filas quedan fuera
-- de los filtros por estatus. Revisar antes de aplicar.
--
-- Comprobaciones previas recomendadas (deben devolver 0 filas):
--   -- contenido que no es JSON válido (rompería A1)
--   SELECT id_rel, contenido FROM rel_formato_asignacion
--    WHERE contenido IS NOT NULL AND btrim(contenido) <> '' AND NOT (contenido IS JSON);
--   -- formatos duplicados (romperían A4)
--   SELECT id_asignacion, id_formatos, COALESCE(parcial, 0) AS parcial, COUNT(*)
--     FROM rel_formato_asignacion GROUP BY 1, 2, 3 HAVING COUNT(*) > 1;
--
-- Todo corre en una transacción: si algo falla no se aplica nada.
-- =====================================================================

BEGIN;

-- A1 ------------------------------------------------------------------
ALTER TABLE rel_formato_asignacion
  ALTER COLUMN contenido TYPE jsonb
  USING CASE WHEN contenido IS NULL OR btrim(contenido) = '' THEN '{}'::jsonb ELSE contenido::jsonb END;
ALTER TABLE rel_formato_asignacion ALTER COLUMN contenido SET DEFAULT '{}'::jsonb;
ALTER TABLE rel_formato_asignacion ALTER COLUMN contenido SET NOT NULL;

-- A2 ------------------------------------------------------------------
ALTER TABLE asignacion ALTER COLUMN estatus SET DEFAULT 'ACTIVA';

-- A3 ------------------------------------------------------------------
ALTER TABLE rel_formato_asignacion ALTER COLUMN estatus            SET DEFAULT 'BORRADOR';
ALTER TABLE rel_formato_asignacion ALTER COLUMN estatus_evaluacion SET DEFAULT 'PENDIENTE';
ALTER TABLE rel_formato_asignacion ALTER COLUMN parcial            SET DEFAULT 0;
ALTER TABLE solicitud_interes      ALTER COLUMN estatus            SET DEFAULT 'PENDIENTE';
ALTER TABLE alumno                 ALTER COLUMN estatus            SET DEFAULT 'ACTIVO';

-- Datos: filas ya existentes con NULL toman el mismo valor que tendría una fila nueva
UPDATE asignacion             SET estatus = 'ACTIVA'               WHERE estatus IS NULL;
UPDATE rel_formato_asignacion SET estatus = 'BORRADOR'             WHERE estatus IS NULL;
UPDATE rel_formato_asignacion SET estatus_evaluacion = 'PENDIENTE' WHERE estatus_evaluacion IS NULL;
UPDATE rel_formato_asignacion SET parcial = 0                      WHERE parcial IS NULL;
UPDATE solicitud_interes      SET estatus = 'PENDIENTE'            WHERE estatus IS NULL;
UPDATE alumno                 SET estatus = 'ACTIVO'               WHERE estatus IS NULL;

-- A4 ------------------------------------------------------------------
-- NULLS NOT DISTINCT: un parcial NULL explícito también cuenta como repetido
ALTER TABLE rel_formato_asignacion
  ADD CONSTRAINT rel_formato_asignacion_unico UNIQUE NULLS NOT DISTINCT (id_asignacion, id_formatos, parcial);

COMMIT;
