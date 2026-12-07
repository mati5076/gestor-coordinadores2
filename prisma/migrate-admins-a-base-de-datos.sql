-- Los administradores ya NO están fijos en el código (antes: ADMIN_EMAILS en lib/auth.ts).
-- Ahora el rol vive en la base (columna "esAdmin") y lo da o quita el super administrador desde la página.
--
-- EJECUTAR UNA VEZ en el SQL Editor de Supabase ANTES de desplegar esta versión, para que quienes eran
-- administradores no pierdan el acceso. (Requiere la columna "esAdmin": prisma/migrate-super-admin.sql o `npx prisma db push`.)
UPDATE "User"
SET "esAdmin" = true
WHERE lower("email") IN ('admin@inacapmail.cl', 'jalvarezg@inacap.cl');

-- Comprobar el resultado:
-- SELECT "nombre", "email", "esAdmin", "habilitado" FROM "User" WHERE "esAdmin" = true;
