-- 1) Nuevo estado "impactado" en archivos_procesados: el comprobante ya generó su movimiento en cuenta corriente.
ALTER TABLE public.archivos_procesados DROP CONSTRAINT IF EXISTS archivos_procesados_estado_check;
ALTER TABLE public.archivos_procesados ADD CONSTRAINT archivos_procesados_estado_check
  CHECK (estado = ANY (ARRAY['pendiente'::text, 'revision'::text, 'procesado'::text, 'impactado'::text]));

-- 2) Trazabilidad de listas de precios importadas (una fila por importación aplicada).
CREATE TABLE IF NOT EXISTS public.listas_importadas (
  id_lista_importada bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  id_proveedor integer NOT NULL REFERENCES public.proveedores(id_proveedor),
  nombre_lista text NOT NULL,
  fecha_lista date NOT NULL,
  usuario_responsable text NOT NULL,
  filas_totales integer NOT NULL DEFAULT 0,
  resumen jsonb NOT NULL DEFAULT '{}'::jsonb,
  estado_final text NOT NULL,
  fecha_registro timestamp without time zone NOT NULL DEFAULT now(),
  CONSTRAINT listas_importadas_estado_check CHECK (estado_final = ANY (ARRAY['aplicado'::text, 'aplicado_con_errores'::text]))
);

CREATE INDEX IF NOT EXISTS listas_importadas_proveedor_idx ON public.listas_importadas (id_proveedor, fecha_lista DESC);

ALTER TABLE public.listas_importadas ENABLE ROW LEVEL SECURITY;

CREATE POLICY listas_importadas_admin ON public.listas_importadas
  FOR ALL
  USING (public.es_admin())
  WITH CHECK (public.es_admin());
