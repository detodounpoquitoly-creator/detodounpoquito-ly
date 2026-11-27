-- aplicar_costos_comprobantes: un importe en 0 nunca pisa un costo.
-- La vista v_costos_comprobante excluye importe_total = 0, pero deja pasar un renglón con precio_unitario = 0 e
-- importe > 0: su costo_comprobante_bruto es 0 y la función escribía costo_base = 0 (el coalesce no cubre el 0).
-- Único cambio respecto de la función que está en la base (leída el 27/11/2026): el "continue when".
-- No modifica datos. Aplicar en el SQL editor de Supabase (proyecto dtup-petshop).
-- La siguen usando mapeo/vincular, la pantalla de costos y el proceso automático
-- (el botón "2 · Aplicar efectos" ya no la llama).
create or replace function public.aplicar_costos_comprobantes(p_productos integer[])
 returns integer
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  r record;
  v_user text;
  v_n int := 0;
  v_ant numeric;
  v_ant_d numeric;
  v_net numeric;
begin
  if not (public.es_admin() or public.tiene_permiso('productos.costos')) then raise exception 'No autorizado'; end if;
  select coalesce(nombre, auth.uid()::text) into v_user from perfiles where id = auth.uid();
  for r in
    select v.*,
           round(coalesce(p.costo_base, 0) * (1 - coalesce(p.descuento_pct, 0) / 100), 2) as neto_actual,
           coalesce(p.descuento_pct, 0) as descuento_producto
      from public.v_costos_comprobante v
      join public.productos p using (id_producto)
     where v.id_producto = any(p_productos)
  loop
    continue when coalesce(r.costo_comprobante_bruto, 0) <= 0 or coalesce(r.costo_comprobante, 0) <= 0;
    select nullif(costo_base, 0), descuento_pct into v_ant, v_ant_d from productos where id_producto = r.id_producto;
    if r.neto_actual = 0 or r.costo_comprobante > r.neto_actual then
      v_net := round(r.costo_comprobante / nullif(1 - coalesce(r.descuento_producto, 0) / 100, 0), 2);
      update productos
         set costo_base = coalesce(r.costo_comprobante_bruto, v_net),
             descuento_pct = case when coalesce(r.descuento_pct, 0) > 0 and coalesce(r.descuento_pct, 0) <= 40 then r.descuento_pct else descuento_pct end
       where id_producto = r.id_producto;
      perform recalcular_producto(r.id_producto);
      insert into historial_costos (id_producto, costo_anterior, costo_nuevo, origen_cambio, usuario_responsable)
        values (r.id_producto, v_ant, coalesce(r.costo_comprobante_bruto, v_net), 'COMPRA ' || r.numero_comprobante, v_user);
      v_n := v_n + 1;
    end if; -- igual o menor: si baja, se confirma desde v_costos_bajaron
  end loop;
  return v_n;
end $function$;
