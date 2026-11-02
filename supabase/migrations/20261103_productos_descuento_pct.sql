-- Descuento editable por producto (%). Filas existentes quedan en 0 (sin descuento). No cambia costos ya calculados.
ALTER TABLE public.productos ADD COLUMN IF NOT EXISTS descuento_pct numeric(5,2) NOT NULL DEFAULT 0;
