-- Registro de pedidos web: los pedidos que se mueven al registro salen de la lista activa (Ventas > Pedidos web)
-- y quedan en Ventas > Registro. No cambian el estado ni el stock.
ALTER TABLE public.ventas ADD COLUMN IF NOT EXISTS en_registro boolean NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS ventas_en_registro_idx ON public.ventas (en_registro) WHERE canal = 'WEB';

-- Mover a registro o sacar del registro (mismo permiso que cambiar_estado_pedido).
CREATE OR REPLACE FUNCTION public.archivar_pedido(p_id_venta integer, p_en_registro boolean)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
begin
  if not public.tiene_permiso('pedidos') then raise exception 'No autorizado'; end if;
  update public.ventas set en_registro = p_en_registro where id_venta = p_id_venta and canal = 'WEB';
  if not found then raise exception 'Pedido inexistente'; end if;
end $function$;

-- Borra un pedido web de la base. Solo si no hay plata cobrada de por medio:
--  - PENDIENTE: devuelve al stock lo que había descontado al crear el pedido (como una anulación).
--  - ANULADA: el stock ya volvió al anularse, no se toca.
--  - PAGADA / ENTREGADA: son ventas con pagos o entregas registradas; se mueven al registro, no se borran.
CREATE OR REPLACE FUNCTION public.borrar_pedido(p_id_venta integer)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
declare v record; it record; v_user text; v_nuevo numeric;
begin
  if not public.tiene_permiso('pedidos') then raise exception 'No autorizado'; end if;
  select * into v from public.ventas where id_venta = p_id_venta and canal = 'WEB' for update;
  if not found then raise exception 'Pedido inexistente'; end if;
  if v.estado not in ('PENDIENTE', 'ANULADA') then
    raise exception 'Solo se borran pedidos pendientes o anulados. Un pedido % se mueve al registro.', v.estado;
  end if;
  if exists (select 1 from public.pagos where id_venta = v.id_venta) then
    raise exception 'El pedido tiene pagos registrados: se mueve al registro, no se borra.';
  end if;
  select coalesce(nombre, auth.uid()::text) into v_user from public.perfiles where id = auth.uid();

  if v.estado = 'PENDIENTE' then
    for it in select id_producto, cantidad from public.items_venta where id_venta = v.id_venta loop
      update public.productos set stock_actual = stock_actual + it.cantidad, fecha_actualizacion = now()
        where id_producto = it.id_producto returning stock_actual into v_nuevo;
      insert into public.movimientos_stock (id_producto, tipo_movimiento, cantidad, stock_resultante, origen, referencia_id, usuario_responsable)
      values (it.id_producto, 'ENTRADA', it.cantidad, v_nuevo, 'BORRADO_PEDIDO', v.id_venta::text, v_user);
    end loop;
  end if;

  delete from public.items_venta where id_venta = v.id_venta;
  delete from public.ventas where id_venta = v.id_venta;
end $function$;
