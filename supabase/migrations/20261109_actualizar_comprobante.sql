-- Actualización atómica de comprobante: corrección de impacto (CC y stock) + campos editables, en una sola transacción.
-- Motivo: antes, el PUT llamaba corregir_impacto_comprobante y después hacía el update. Si el update fallaba,
-- la corrección ya estaba commiteada (media corrección). Ahora una excepción en cualquier paso revierte todo.
-- Los errores de negocio se levantan con RAISE EXCEPTION (SQLSTATE P0001) y la ruta los devuelve como 4xx con su mensaje.

CREATE OR REPLACE FUNCTION public.actualizar_comprobante(
  p_id integer, p_upd jsonb, p_corrige boolean, p_cta boolean, p_stock boolean, p_usuario text, p_motivo text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER AS $$
declare
  corr jsonb := '{}'::jsonb;
begin
  perform 1 from comprobantes_compra where id_comprobante = p_id;
  if not found then raise exception 'Comprobante inexistente'; end if;

  -- Corrección de impacto (si se pidió). Usa el mismo transaction que el update de abajo.
  if p_corrige then
    corr := corregir_impacto_comprobante(p_id, p_cta, p_stock, p_usuario, p_motivo);
  end if;

  -- Campos editables. Solo se tocan los que vienen en p_upd (las claves ausentes conservan su valor).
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
