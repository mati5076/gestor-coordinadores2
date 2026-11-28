-- ============================================================================
-- Migración: varias materias por estudiante + carreras por coordinador.
--
-- Orden:
--   1. npx prisma db push          (crea las tablas "Carrera", "Materia" y "_CarreraToUser";
--                                   NO borra columnas: las antiguas de "Student" se conservan)
--   2. Ejecuta este archivo en el SQL Editor de Supabase (se puede correr más de una vez).
-- ============================================================================

-- 1) Catálogo de carreras: una por cada carrera que ya aparece en los estudiantes.
INSERT INTO "Carrera" ("id", "nombre")
SELECT 'car_' || md5(c), c
FROM (SELECT DISTINCT trim("carrera") AS c FROM "Student" WHERE trim("carrera") <> '') t
ON CONFLICT ("nombre") DO NOTHING;

-- 2) Cada estudiante que aún no tiene materias recibe UNA con los datos que ya tenía
--    (sección/materia, tipo, asistencia mínima, asistencia, rendimiento y evaluaciones).
--    Si no tenía nombre de materia/sección se llama "General". Después puedes agregarle más desde la ficha.
INSERT INTO "Materia" ("id", "studentId", "nombre", "modalidad", "asistenciaMinima", "asistencia", "rendimiento", "evaluacionesPerdidas")
SELECT 'mat_' || md5(s."id"), s."id", COALESCE(NULLIF(trim(s."seccion"), ''), 'General'),
       s."modalidad", s."asistenciaMinima", s."asistencia", s."rendimiento", s."evaluacionesPerdidas"
FROM "Student" s
WHERE NOT EXISTS (SELECT 1 FROM "Materia" m WHERE m."studentId" = s."id")
ON CONFLICT DO NOTHING;

-- 3) Para que nadie pierda acceso el día de la migración, cada cuenta existente queda con TODAS las carreras.
--    Luego el administrador va dejando a cada coordinador solo con las suyas desde Administración.
--    (Si prefieres partir sin ninguna asignada, borra este bloque: los coordinadores no verán estudiantes
--     hasta que el administrador les asigne carreras.)
INSERT INTO "_CarreraToUser" ("A", "B")
SELECT c."id", u."id" FROM "Carrera" c CROSS JOIN "User" u
ON CONFLICT DO NOTHING;
