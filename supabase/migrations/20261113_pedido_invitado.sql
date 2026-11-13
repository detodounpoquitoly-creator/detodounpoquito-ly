-- Pedido web como invitado: crear_pedido acepta nombre y WhatsApp y no exige sesión.
-- Mantiene la lógica de stock, precios y descuentos de 20261025_crecimiento_organico.sql.
-- El descuento por recomendación sigue aplicándose solo a pedidos con sesión (referidos.user_id es uuid).

drop function if exists public.crear_pedido(jsonb, integer, text);
drop function if exists public.crear_pedido(jsonb, integer, text, text);

create or replace function public.crear_pedido(
  p_items jsonb,
  p_id_medio integer,
  p_nota text default null,
  p_codigo_ref text default null,
  p_nombre text default null,
  p_telefono text default null,
  p_email text default null
)
returns integer language plpgsql security definer set search_path to 'public' as $function$
declare
  v_uid uuid := auth.uid(); v_cli integer; v_id integer; v_user text; it jsonb; prod record;
  v_cant numeric; v_precio numeric; v_imp numeric; v_total numeric := 0; v_nuevo numeric;
  v_pct numeric; v_desc numeric := 0; v_premio integer; v_dueno uuid; v_cod text;
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'El carrito está vacío'; end if;
  if not exists (select 1 from public.medios_pago where id_medio = p_id_medio and activo) then raise exception 'Elegí un medio de pago válido'; end if;

  if v_uid is null then
    if coalesce(trim(p_nombre), '') = '' or coalesce(trim(p_telefono), '') = '' then
      raise exception 'Ingresá tu nombre y WhatsApp para hacer el pedido';
    end if;
    v_user := left(trim(p_nombre), 150);
    select id_cliente into v_cli from public.clientes
     where user_id is null and telefono = left(trim(p_telefono), 30)
     order by id_cliente limit 1;
    if v_cli is null then
      insert into public.clientes (nombre, telefono, email)
      values (left(trim(p_nombre), 200), left(trim(p_telefono), 30), nullif(lower(trim(p_email)), ''))
      returning id_cliente into v_cli;
    else
      update public.clientes
         set nombre = left(trim(p_nombre), 200),
             email = coalesce(nullif(lower(trim(p_email)), ''), email)
       where id_cliente = v_cli;
    end if;
  else
    select coalesce(p.nombre, u.email) into v_user from auth.users u left join public.perfiles p on p.id = u.id where u.id = v_uid;
    select id_cliente into v_cli from public.clientes where user_id = v_uid;
    if v_cli is null then
      insert into public.clientes (nombre, email, user_id)
      select coalesce(p.nombre, u.email), u.email, u.id from auth.users u left join public.perfiles p on p.id = u.id where u.id = v_uid
      returning id_cliente into v_cli;
    end if;
  end if;

  insert into public.ventas (operacion_id, id_cliente, usuario_responsable, canal, estado, id_medio_pedido, nota_pedido)
  values ('W-' || to_char(now() at time zone 'America/Argentina/Buenos_Aires','YYMMDDHH24MISS') || '-' || substr(gen_random_uuid()::text,1,4),
          v_cli, v_user, 'WEB', 'PENDIENTE', p_id_medio, nullif(trim(p_nota), ''))
  returning id_venta into v_id;

  for it in select * from jsonb_array_elements(p_items) loop
    v_cant := (it->>'cantidad')::numeric;
    select * into prod from public.productos where id_producto = (it->>'id_producto')::integer and estado = 'ACTIVO' and visible_web for update;
    if not found then raise exception 'Un producto del carrito ya no está disponible'; end if;
    if v_cant is null or v_cant <= 0 then raise exception 'Cantidad inválida en %', prod.nombre; end if;
    if not prod.es_fraccion and v_cant <> trunc(v_cant) then raise exception '% se vende por unidad entera', prod.nombre; end if;
    select coalesce(
      (select o.precio_oferta from public.ofertas o where o.id_producto = prod.id_producto and o.activa and o.desde <= now() and (o.hasta is null or o.hasta > now()) order by o.desde desc limit 1),
      (select pr.precio_publico from public.precios pr where pr.id_producto = prod.id_producto)) into v_precio;
    if v_precio is null then raise exception '% no tiene precio', prod.nombre; end if;
    v_imp := round(v_cant * v_precio, 2);
    insert into public.items_venta (id_venta, id_producto, cantidad, precio_unitario, importe_total) values (v_id, prod.id_producto, v_cant, v_precio, v_imp);
    v_nuevo := prod.stock_actual - v_cant;
    update public.productos set stock_actual = v_nuevo, fecha_actualizacion = now() where id_producto = prod.id_producto;
    insert into public.movimientos_stock (id_producto, tipo_movimiento, cantidad, stock_resultante, origen, referencia_id, usuario_responsable)
    values (prod.id_producto, 'SALIDA', v_cant, v_nuevo, 'PEDIDO_WEB', v_id::text, v_user);
    v_total := v_total + v_imp;
  end loop;

  -- El premio/bienvenida por recomendación necesita una cuenta: en pedidos de invitado no se aplica.
  if v_uid is not null then
    v_pct := _referido_pct();
    if v_pct > 0 then
      select id_referido into v_premio from referidos where referidor = v_uid and premio_estado = 'DISPONIBLE'
      order by id_referido limit 1 for update;
      if v_premio is not null then
        v_desc := round(v_total * v_pct / 100, 2);
        update referidos set premio_estado = 'USADO', id_venta_premio = v_id, descuento_premio = v_desc where id_referido = v_premio;
      else
        v_cod := upper(trim(coalesce(p_codigo_ref, '')));
        select user_id into v_dueno from codigos_referido where codigo = v_cod;
        if v_dueno is not null and v_dueno <> v_uid
           and not exists (select 1 from referidos where referido = v_uid)
           and not exists (select 1 from ventas v where v.id_cliente = v_cli and v.id_venta <> v_id and v.estado <> 'ANULADA') then
          v_desc := round(v_total * v_pct / 100, 2);
          insert into referidos (referidor, referido, codigo, id_venta_referido, descuento_referido)
          values (v_dueno, v_uid, v_cod, v_id, v_desc);
        end if;
      end if;
    end if;
  end if;

  update public.ventas set subtotal = v_total, descuento_global = v_desc, total = v_total - v_desc where id_venta = v_id;
  return v_id;
end $function$;

grant execute on function public.crear_pedido(jsonb, integer, text, text, text, text, text) to anon, authenticated;
