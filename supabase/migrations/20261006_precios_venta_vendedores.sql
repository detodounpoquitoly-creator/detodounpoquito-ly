-- Vendedores con 'productos.precios' (sin 'productos.costos') pueden ver y editar
-- precio público / reventa sin acceder a costos ni márgenes.
-- La tabla precios sigue bloqueada por RLS a 'productos.costos' (web_admin_all).

-- 1) Vista de solo lectura sin columnas de costo/margen
create or replace view public.precios_venta as
select id_precio, id_producto, precio_publico, precio_reventa, fecha_actualizacion
from public.precios
where public.tiene_permiso('productos.precios')
   or public.tiene_permiso('productos.costos');

revoke all on public.precios_venta from anon, public;
grant select on public.precios_venta to authenticated;

-- 2) RPC para guardar precios de venta (el trigger guardia_campos_precios sigue validando)
create or replace function public.guardar_precio_venta(
  p_id_producto integer,
  p_precio_publico numeric,
  p_precio_reventa numeric
) returns void
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if not public.tiene_permiso('productos.precios') then
    raise exception 'Sin permiso para editar precios';
  end if;

  update public.precios
     set precio_publico = p_precio_publico,
         precio_reventa = p_precio_reventa,
         fecha_actualizacion = now()
   where id_producto = p_id_producto;

  if not found then
    insert into public.precios (id_producto, precio_publico, precio_reventa, fecha_actualizacion)
    values (p_id_producto, p_precio_publico, p_precio_reventa, now());
  end if;
end $$;

revoke all on function public.guardar_precio_venta(integer, numeric, numeric) from anon, public;
grant execute on function public.guardar_precio_venta(integer, numeric, numeric) to authenticated;
