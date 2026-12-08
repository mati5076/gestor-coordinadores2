-- Índices para acelerar el Panel general y las pantallas de Estudiantes / Atenciones / Alertas.
-- Equivalen a lo agregado en schema.prisma: si usas `npm run db:push` se crean solos; si prefieres SQL, ejecuta este archivo
-- (es seguro repetirlo: IF NOT EXISTS). Los nombres siguen la convención de Prisma.

CREATE INDEX IF NOT EXISTS "Student_carrera_deletedAt_idx" ON "Student"("carrera", "deletedAt");
CREATE INDEX IF NOT EXISTS "Atencion_studentRut_deletedAt_idx" ON "Atencion"("studentRut", "deletedAt");
CREATE INDEX IF NOT EXISTS "Atencion_estado_idx" ON "Atencion"("estado");
CREATE INDEX IF NOT EXISTS "Bitacora_actorEmail_idx" ON "Bitacora"("actorEmail");
