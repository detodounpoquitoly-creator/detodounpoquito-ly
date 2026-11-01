-- Código EAN opcional por producto. Matcheo prioritario en importación de listas y en la Edge Function procesar-comprobante.
ALTER TABLE public.productos ADD COLUMN IF NOT EXISTS codigo_ean text NULL;
CREATE INDEX IF NOT EXISTS productos_codigo_ean_idx ON public.productos (codigo_ean) WHERE codigo_ean IS NOT NULL;
