-- Marca un comprobante como impactado en archivos_procesados. SECURITY DEFINER porque RLS de
-- archivos_procesados solo permite escribir a administradores, y los usuarios con permiso de compras
-- también aprueban comprobantes. Mismo criterio de permiso que puedeProcesar en ComprobantesRecibidos.
CREATE OR REPLACE FUNCTION public.marcar_archivo_impactado(p_id_comprobante integer, p_id_movimiento_cc integer)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT (public.es_admin() OR public.tiene_permiso('compras')) THEN
    RAISE EXCEPTION 'No autorizado para marcar comprobantes como impactados';
  END IF;
  UPDATE public.archivos_procesados
     SET estado = 'impactado',
         id_movimiento_cc = COALESCE(p_id_movimiento_cc, id_movimiento_cc)
   WHERE id_comprobante = p_id_comprobante;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.marcar_archivo_impactado(integer, integer) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.marcar_archivo_impactado(integer, integer) TO authenticated, service_role;
