-- Corrección única: en producción (proyecto dtup-petshop) faltan estas dos funciones.
--   * public.actualizar_comprobante      -> /api/admin/comprobantes/[id] (PUT) falla con "function does not exist".
--   * public.marcar_archivo_impactado    -> la migración 20261101231500 figura aplicada, pero la función no existe.
-- Verificado en solo lectura (2026-11-19): existen corregir_impacto_comprobante(integer,boolean,boolean,text,text),
-- es_admin(), tiene_permiso(text), todas las columnas de comprobantes_compra usadas y archivos_procesados.estado /
-- id_movimiento_cc / id_comprobante. Es idempotente (CREATE OR REPLACE) y no toca datos.
-- Cuerpos idénticos a 20261109_actualizar_comprobante.sql y 20261101_marcar_archivo_impactado_rpc.sql, salvo:
--   * actualizar_comprobante fija search_path y se restringe a service_role: la única que la llama es la ruta del
--     servidor (usa la clave de servicio) y es SECURITY DEFINER sin chequeo de rol propio, así que no debe quedar
--     expuesta a anon/authenticated por PostgREST.

CREATE OR REPLACE FUNCTION public.actualizar_comprobante(
  p_id integer, p_upd jsonb, p_corrige boolean, p_cta boolean, p_stock boolean, p_usuario text, p_motivo text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
declare
  corr jsonb := '{}'::jsonb;
begin
  perform 1 from comprobantes_compra where id_comprobante = p_id;
  if not found then raise exception 'Comprobante inexistente'; end if;

  if p_corrige then
    corr := corregir_impacto_comprobante(p_id, p_cta, p_stock, p_usuario, p_motivo);
  end if;

  if p_upd is not null and p_upd <> '{}'::jsonb then
    update comprobantes_compra c set
      fecha_comprobante    = case when p_upd ? 'fecha_comprobante'    then (p_upd->>'fecha_comprobante')::date    else c.fecha_comprobante end,
      tipo_comprobante     = case when p_upd ? 'tipo_comprobante'     then p_upd->>'tipo_comprobante'             else c.tipo_comprobante end,
      numero_comprobante   = case when p_upd ? 'numero_comprobante'   then p_upd->>'numero_comprobante'           else c.numero_comprobante end,
      subtotal             = case when p_upd ? 'subtotal'             then (p_upd->>'subtotal')::numeric          else c.subtotal end,
      total_iva            = case when p_upd ? 'total_iva'            then (p_upd->>'total_iva')::numeric         else c.total_iva end,
      total_percepciones   = case when p_upd ? 'total_percepciones'   then (p_upd->>'total_percepciones')::numeric else c.total_percepciones end,
      total_comprobante    = case when p_upd ? 'total_comprobante'    then (p_upd->>'total_comprobante')::numeric else c.total_comprobante end,
      estado               = case when p_upd ? 'estado'               then p_upd->>'estado'                       else c.estado end,
      nota_revision        = case when p_upd ? 'nota_revision'        then p_upd->>'nota_revision'                else c.nota_revision end
    where c.id_comprobante = p_id;
  end if;

  return corr;
end $$;

REVOKE EXECUTE ON FUNCTION public.actualizar_comprobante(integer, jsonb, boolean, boolean, boolean, text, text) FROM anon, authenticated, public;
GRANT EXECUTE ON FUNCTION public.actualizar_comprobante(integer, jsonb, boolean, boolean, boolean, text, text) TO service_role;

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
