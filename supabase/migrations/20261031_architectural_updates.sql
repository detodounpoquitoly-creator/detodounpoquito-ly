-- Enable Overselling Toggle
INSERT INTO public.configuracion (clave, valor, actualizado_en)
VALUES ('allow_overselling', 'true', now())
ON CONFLICT (clave) DO UPDATE SET valor = 'true', actualizado_en = now();

-- Indices for Search Optimization
CREATE INDEX IF NOT EXISTS idx_productos_nombre_trgm ON public.productos USING gin (nombre gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_productos_codigo_idx ON public.productos (codigo_interno);
CREATE INDEX IF NOT EXISTS idx_clientes_nombre_trgm ON public.clientes USING gin (nombre gin_trgm_ops);
