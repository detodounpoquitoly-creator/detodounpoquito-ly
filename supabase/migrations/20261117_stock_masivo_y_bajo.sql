-- Fase 2c: stock.
-- 1) Confirmación masiva: habilita el conteo de stock para todos los productos que nunca se confirmaron,
--    sin inventar cantidades (deja el valor del sistema) y con un solo registro de auditoría.
-- 2) Aplicación de ingresos en espera: suma al stock los ingresos que quedaron encolados y los borra.
-- 3) Vista de stock bajo real (mínimo cargado y stock por debajo).

create or replace function public.confirmar_stock_masivo(p_nota text default 'Confirmación masiva inicial')
returns integer
language plpgsql
security definer
set search_path to 'public'
as $$
declare v_user text; v_n integer;
begin
  if not public.tiene_permiso('ingreso') then raise exception 'No autorizado'; end if;
  select coalesce(nombre, auth.uid()::text) into v_user from public.perfiles where id = auth.uid();
  update public.productos
     set stock_confirmado_at = now(), fecha_actualizacion = now()
   where stock_confirmado_at is null;
  get diagnostics v_n = row_count;
  insert into public.auditoria (modulo, accion, descripcion, usuario_responsable)
  values ('STOCK', 'CONFIRMAR_STOCK_MASIVO',
          v_n || ' productos confirmados sin conteo (valor del sistema). ' || coalesce(p_nota, ''), v_user);
  return v_n;
end $$;

create or replace function public.aplicar_ingresos_pendientes()
returns integer
language plpgsql
security definer
set search_path to 'public'
as $$
declare r record; v_n integer := 0; v_nuevo numeric; v_user text;
begin
  if not public.tiene_permiso('ingreso') then raise exception 'No autorizado'; end if;
  select coalesce(nombre, auth.uid()::text) into v_user from public.perfiles where id = auth.uid();
  for r in select * from public.ingresos_sin_confirmar order by id loop
    if exists (select 1 from public.productos where id_producto = r.id_producto and stock_confirmado_at is not null) then
      update public.productos
         set stock_actual = coalesce(stock_actual, 0) + r.cantidad, fecha_actualizacion = now()
       where id_producto = r.id_producto
       returning stock_actual into v_nuevo;
      insert into public.movimientos_stock (id_producto, tipo_movimiento, cantidad, stock_resultante, origen, referencia_id, usuario_responsable)
      values (r.id_producto, 'ENTRADA', r.cantidad, v_nuevo, 'INGRESO', r.nota, coalesce(r.usuario, v_user));
      delete from public.ingresos_sin_confirmar where id = r.id;
      v_n := v_n + 1;
    end if;
  end loop;
  insert into public.auditoria (modulo, accion, descripcion, usuario_responsable)
  values ('STOCK', 'APLICAR_INGRESOS_PENDIENTES', v_n || ' ingresos en espera aplicados al stock.', v_user);
  return v_n;
end $$;

create or replace function public.ingresos_pendientes_resumen()
returns jsonb
language sql
stable
security definer
set search_path to 'public'
as $$
  select jsonb_build_object(
    'filas', count(*),
    'unidades', coalesce(sum(cantidad), 0)
  ) from public.ingresos_sin_confirmar
$$;

create or replace view public.v_stock_bajo
with (security_invoker = true) as
select id_producto, nombre, codigo_interno, codigo_ean, imagen_url, stock_actual, stock_minimo
  from public.productos
 where estado = 'ACTIVO' and stock_minimo > 0 and stock_actual <= stock_minimo;

revoke all on function public.confirmar_stock_masivo(text) from public, anon;
revoke all on function public.aplicar_ingresos_pendientes() from public, anon;
revoke all on function public.ingresos_pendientes_resumen() from public, anon;
grant execute on function public.confirmar_stock_masivo(text) to authenticated, service_role;
grant execute on function public.aplicar_ingresos_pendientes() to authenticated, service_role;
grant execute on function public.ingresos_pendientes_resumen() to authenticated, service_role;
grant select on public.v_stock_bajo to authenticated;
