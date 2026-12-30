-- =====================================================================
-- 006 · Contactos de la unidad económica: mentor académico y responsable
-- Base: DDL real + 001 a 005.
--
-- Los captura el Mentor de UE en su perfil y son de su unidad económica. Son datos de contacto: no crean ni
-- modifican cuentas de api-svc-personal, y no cambian el Mentor Académico de cada asignación.
-- Van en tabla aparte, y no en empresa, para que no salgan en el catálogo que ven los alumnos.
--
-- Solo crea una tabla. Idempotente y en una transacción: si algo falla no se aplica nada.
-- =====================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS contacto_empresa (
    id_empresa          INT          NOT NULL REFERENCES empresa(id_empresa) ON DELETE CASCADE,
    tipo                VARCHAR(20)  NOT NULL,
    grado_academico     VARCHAR(100),
    nombre_completo     VARCHAR(250) NOT NULL,
    telefono            VARCHAR(30),
    correo              VARCHAR(150),
    fecha_actualizacion TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    CONSTRAINT contacto_empresa_pk PRIMARY KEY (id_empresa, tipo),
    CONSTRAINT contacto_empresa_tipo_check CHECK (tipo IN ('MENTOR_ACADEMICO', 'RESPONSABLE'))
);

COMMENT ON TABLE contacto_empresa IS 'Mentor académico y responsable de la unidad económica, capturados por el Mentor de UE en su perfil.';

COMMIT;
