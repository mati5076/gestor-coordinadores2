-- Super administrador: permite que el super admin otorgue o quite el rol de administrador desde la página.
-- Ejecutar en el SQL Editor de Supabase, o usar `npx prisma db push`.
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "esAdmin" BOOLEAN NOT NULL DEFAULT false;
