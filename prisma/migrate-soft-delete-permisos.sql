-- Ejecutar DESPUÉS de `npx prisma db push` (que crea las columnas nuevas). Es opcional y seguro de repetir.

-- 1) Casos ya cerrados: calcula el tiempo exacto hasta el cierre (cierre − creación) para los que no lo tienen.
UPDATE "Atencion"
SET "tiempoCierreSeg" = GREATEST(0, EXTRACT(EPOCH FROM ("fechaCierre" - "createdAt")))::int
WHERE "estado" = 'cerrado' AND "fechaCierre" IS NOT NULL AND "tiempoCierreSeg" IS NULL;

-- 2) Permisos: las cuentas existentes conservan lo que podían hacer (la base los crea en true).
--    Si prefieres que partan sin permisos y dárselos tú desde Administración → Permisos de coordinadores:
-- UPDATE "User" SET "permEliminar" = false, "permImportar" = false, "permExportar" = false;
