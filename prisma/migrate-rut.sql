-- ============================================================================
-- Migración: el RUT pasa a ser la clave primaria de "Student".
--
--   Student.id (cuid)            →  Student.rut  (PRIMARY KEY, único)
--   Materia/Atencion/Derivacion  →  studentId  pasa a  studentRut  (FOREIGN KEY → Student.rut)
--   AlertEmailLog.studentId      →  studentRut
--
-- CUÁNDO: una sola vez, en el SQL Editor de Supabase, ANTES de `npx prisma db push`
-- (db push no sabe convertir una clave primaria con datos y propondría borrar la columna).
-- Hazlo con un respaldo reciente. Todo corre en una transacción: si algo falla, no queda nada a medias.
--
-- QUÉ RUT LES PONE A LOS ESTUDIANTES QUE YA EXISTEN:
--   * Si su matrícula es un RUT válido (se comprueba el dígito verificador; ej. "12.345.678-5" o "123456785"),
--     se usa como RUT normalizado ("12345678-5").
--   * Si no (ej. "2022-0143"), recibe un RUT provisorio "SIN-RUT-1", "SIN-RUT-2"…
--     Busca los provisorios con:  SELECT rut, nombre, matricula FROM "Student" WHERE rut LIKE 'SIN-RUT-%';
--     y corrígelos desde la ficha del estudiante (Editar datos → RUT): el cambio se propaga solo
--     a sus materias y atenciones (ON UPDATE CASCADE).
--     Ojo: una matrícula numérica cuyo dígito final casualmente cuadre como verificador se tomaría por RUT;
--     revisa la lista con:  SELECT rut, matricula, nombre FROM "Student" WHERE rut NOT LIKE 'SIN-RUT-%';
--   * Si dos estudiantes terminaran con el mismo RUT, la transacción falla en el paso 6 y se deshace;
--     corrige la matrícula repetida y vuelve a ejecutar.
-- ============================================================================

BEGIN;

-- 1) Nueva columna con el RUT de cada estudiante.
ALTER TABLE "Student" ADD COLUMN "rut" TEXT;

-- Dígito verificador chileno (módulo 11), solo para esta migración (la función es temporal).
CREATE FUNCTION pg_temp.rut_valido(c TEXT) RETURNS BOOLEAN AS $f$
DECLARE
  cuerpo TEXT; dv TEXT; suma INT := 0; mult INT := 2; i INT; r INT; esperado TEXT;
BEGIN
  IF length(c) < 2 THEN RETURN FALSE; END IF;
  cuerpo := left(c, length(c) - 1);
  dv := right(c, 1);
  IF cuerpo !~ '^[0-9]{1,9}$' THEN RETURN FALSE; END IF;
  FOR i IN REVERSE length(cuerpo)..1 LOOP
    suma := suma + substr(cuerpo, i, 1)::INT * mult;
    mult := CASE WHEN mult = 7 THEN 2 ELSE mult + 1 END;
  END LOOP;
  r := 11 - (suma % 11);
  esperado := CASE r WHEN 11 THEN '0' WHEN 10 THEN 'K' ELSE r::TEXT END;
  RETURN esperado = dv;
END
$f$ LANGUAGE plpgsql;

WITH base AS (
  SELECT "id",
         "matricula",
         upper(regexp_replace("matricula", '[^0-9kK]', '', 'g')) AS compacto,
         row_number() OVER (ORDER BY "createdAt", "id") AS n
  FROM "Student"
)
UPDATE "Student" s
SET "rut" = CASE
  WHEN b."matricula" ~ '^[[:space:]0-9.kK-]+$'
       AND length(b.compacto) BETWEEN 7 AND 10
       AND pg_temp.rut_valido(b.compacto)
    THEN (left(b.compacto, length(b.compacto) - 1))::BIGINT::TEXT || '-' || right(b.compacto, 1)
  ELSE 'SIN-RUT-' || b.n
END
FROM base b
WHERE s."id" = b."id";

-- 2) Columna studentRut en las tablas que apuntan al estudiante, copiando el RUT de su estudiante.
ALTER TABLE "Materia"        ADD COLUMN "studentRut" TEXT;
ALTER TABLE "Atencion"       ADD COLUMN "studentRut" TEXT;
ALTER TABLE "Derivacion"     ADD COLUMN "studentRut" TEXT;
ALTER TABLE "AlertEmailLog"  ADD COLUMN "studentRut" TEXT;

UPDATE "Materia"       t SET "studentRut" = s."rut" FROM "Student" s WHERE t."studentId" = s."id";
UPDATE "Atencion"      t SET "studentRut" = s."rut" FROM "Student" s WHERE t."studentId" = s."id";
UPDATE "Derivacion"    t SET "studentRut" = s."rut" FROM "Student" s WHERE t."studentId" = s."id";
UPDATE "AlertEmailLog" t SET "studentRut" = s."rut" FROM "Student" s WHERE t."studentId" = s."id";

-- Un registro de avisos sin estudiante ya no sirve.
DELETE FROM "AlertEmailLog" WHERE "studentRut" IS NULL;

-- 3) Quita las claves foráneas, índices y columnas antiguas.
ALTER TABLE "Materia"    DROP CONSTRAINT IF EXISTS "Materia_studentId_fkey";
ALTER TABLE "Atencion"   DROP CONSTRAINT IF EXISTS "Atencion_studentId_fkey";
ALTER TABLE "Derivacion" DROP CONSTRAINT IF EXISTS "Derivacion_studentId_fkey";

DROP INDEX IF EXISTS "Materia_studentId_nombre_key";
DROP INDEX IF EXISTS "Materia_studentId_idx";

ALTER TABLE "Materia"       DROP COLUMN "studentId";
ALTER TABLE "Atencion"      DROP COLUMN "studentId";
ALTER TABLE "Derivacion"    DROP COLUMN "studentId";

ALTER TABLE "AlertEmailLog" DROP CONSTRAINT IF EXISTS "AlertEmailLog_pkey";
ALTER TABLE "AlertEmailLog" DROP COLUMN "studentId";

-- 4) Las columnas nuevas son obligatorias.
ALTER TABLE "Materia"       ALTER COLUMN "studentRut" SET NOT NULL;
ALTER TABLE "Atencion"      ALTER COLUMN "studentRut" SET NOT NULL;
ALTER TABLE "Derivacion"    ALTER COLUMN "studentRut" SET NOT NULL;
ALTER TABLE "AlertEmailLog" ALTER COLUMN "studentRut" SET NOT NULL;

-- 5) La clave primaria de AlertEmailLog pasa a ser el RUT.
ALTER TABLE "AlertEmailLog" ADD CONSTRAINT "AlertEmailLog_pkey" PRIMARY KEY ("studentRut");

-- 6) La clave primaria de Student pasa a ser el RUT (aquí falla si hay RUT repetidos).
ALTER TABLE "Student" DROP CONSTRAINT "Student_pkey";
ALTER TABLE "Student" DROP COLUMN "id";
ALTER TABLE "Student" ALTER COLUMN "rut" SET NOT NULL;
ALTER TABLE "Student" ADD CONSTRAINT "Student_pkey" PRIMARY KEY ("rut");

-- 7) Índices y claves foráneas nuevas (mismos nombres que usa Prisma).
CREATE UNIQUE INDEX "Materia_studentRut_nombre_key" ON "Materia"("studentRut", "nombre");
CREATE INDEX "Materia_studentRut_idx"   ON "Materia"("studentRut");
CREATE INDEX "Atencion_studentRut_idx"  ON "Atencion"("studentRut");

ALTER TABLE "Materia"    ADD CONSTRAINT "Materia_studentRut_fkey"
  FOREIGN KEY ("studentRut") REFERENCES "Student"("rut") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Atencion"   ADD CONSTRAINT "Atencion_studentRut_fkey"
  FOREIGN KEY ("studentRut") REFERENCES "Student"("rut") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Derivacion" ADD CONSTRAINT "Derivacion_studentRut_fkey"
  FOREIGN KEY ("studentRut") REFERENCES "Student"("rut") ON DELETE CASCADE ON UPDATE CASCADE;

COMMIT;

-- Después: `npx prisma db push` (solo crea la tabla nueva "Bitacora"; no debe pedir borrar nada).
