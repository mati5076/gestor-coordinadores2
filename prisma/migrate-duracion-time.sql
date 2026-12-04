-- Duración de la atención como tipo TIME (HH:MM:SS).
-- Ejecutar UNA VEZ en el SQL Editor de Supabase ANTES de `npx prisma db push`. Es seguro de repetir.
-- Conserva los datos: usa el valor exacto en segundos (duracionSeg) y, si no existe (atenciones antiguas), los minutos (duracionMin).

-- 1) Columna nueva de tipo time (sin fracciones de segundo).
ALTER TABLE "Atencion" ADD COLUMN IF NOT EXISTS "duracion" time(0) NOT NULL DEFAULT '00:00:00';

-- 2) Pasa los valores antiguos a la columna nueva (máximo 23:59:59, que es el límite del tipo time).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'Atencion' AND column_name = 'duracionMin') THEN
    UPDATE "Atencion"
    SET "duracion" = make_interval(secs => LEAST(86399, GREATEST(0, COALESCE("duracionSeg", "duracionMin" * 60))))::time;
  END IF;
END $$;

-- 3) Elimina las columnas antiguas (ya no están en schema.prisma).
ALTER TABLE "Atencion" DROP COLUMN IF EXISTS "duracionSeg";
ALTER TABLE "Atencion" DROP COLUMN IF EXISTS "duracionMin";
