-- Crecimiento orgánico: mascotas con recordatorio de reposición, referidos con descuento y medición.
--   1. mascotas_cliente + reposiciones(): cada cliente carga su mascota, el alimento y cada cuántos días lo compra;
--      la fecha estimada sale de su última compra de ese producto. El aviso push lo manda /api/reposicion/avisar.
--   2. codigos_referido + referidos: el cliente comparte su código; el amigo tiene referido_pct % en su primer pedido
--      y, cuando ese pedido se paga o entrega, el que recomendó tiene el mismo % en su próximo pedido.
--      El descuento lo aplica crear_pedido (nunca el navegador) y queda en ventas.descuento_global.
--   3. eventos_crecimiento + metricas_crecimiento(): qué se comparte, visitas por link, repeticiones y recompra.
--   4. cuidados_mascota: calendario de cada mascota (pipeta, baño, vacuna...) con la última fecha y cada cuántos
--      días se repite; con "recordar" el aviso push sale con el de reposición.

insert into public.configuracion (clave, valor) values ('referido_pct', '10'), ('reposicion_dias_aviso', '3')
on conflict (clave) do nothing;

-- ---------- 1. Mascotas y reposición ----------
create table if not exists public.mascotas_cliente (
  id_mascota serial primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  nombre text not null check (length(trim(nombre)) between 1 and 40),
  especie text not null default 'perro' check (especie in ('perro', 'gato', 'otro')),
  -- Alimento (opcional): sin alimento la mascota igual tiene su calendario de cuidados.
  id_producto integer references public.productos(id_producto),
  dias_duracion integer check (dias_duracion between 1 and 365),
  ultimo_aviso date,
  creado_en timestamptz not null default now(),
  check ((id_producto is null) = (dias_duracion is null))
);
create index if not exists mascotas_cliente_user on public.mascotas_cliente (user_id);
alter table public.mascotas_cliente enable row level security;
create policy mascotas_sel on public.mascotas_cliente for select using (user_id = auth.uid() or public.es_staff());
create policy mascotas_ins on public.mascotas_cliente for insert with check (user_id = auth.uid());
create policy mascotas_upd on public.mascotas_cliente for update using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy mascotas_del on public.mascotas_cliente for delete using (user_id = auth.uid());

-- Base sin filtro de usuario: no se expone (solo la usan las funciones de abajo).
create or replace function public._reposiciones_base()
returns table (id_mascota integer, mascota text, especie text, id_producto integer, producto text, ultima_compra date,
               fecha_estimada date, dias_restantes integer, user_id uuid, cliente text, telefono text, ultimo_aviso date)
language sql stable security definer set search_path to 'public' as $$
  select m.id_mascota, m.nombre, m.especie, m.id_producto, p.nombre::text, uc.f, uc.f + m.dias_duracion,
         (uc.f + m.dias_duracion) - (now() at time zone 'America/Argentina/Buenos_Aires')::date,
         m.user_id, coalesce(c.nombre, pf.nombre)::text, coalesce(c.telefono, pf.telefono)::text, m.ultimo_aviso
  from mascotas_cliente m
  join productos p on p.id_producto = m.id_producto
  left join clientes c on c.user_id = m.user_id
  left join perfiles pf on pf.id = m.user_id
  cross join lateral (
    select coalesce((select max(v.fecha_venta)::date from ventas v join items_venta i on i.id_venta = v.id_venta
                     where v.id_cliente = c.id_cliente and i.id_producto = m.id_producto and v.estado <> 'ANULADA'),
                    m.creado_en::date) as f
  ) uc
$$;
revoke all on function public._reposiciones_base() from public, anon, authenticated;

-- Las del cliente logueado; con p_todas = true y personal del local, las de todos (con nombre y teléfono).
create or replace function public.reposiciones(p_todas boolean default false)
returns table (id_mascota integer, mascota text, especie text, id_producto integer, producto text, ultima_compra date,
               fecha_estimada date, dias_restantes integer, cliente text, telefono text)
language sql stable security definer set search_path to 'public' as $$
  select r.id_mascota, r.mascota, r.especie, r.id_producto, r.producto, r.ultima_compra, r.fecha_estimada, r.dias_restantes,
         case when p_todas then r.cliente end, case when p_todas then r.telefono end
  from _reposiciones_base() r
  where (not p_todas and r.user_id = auth.uid()) or (p_todas and public.es_staff())
  order by r.fecha_estimada
$$;
grant execute on function public.reposiciones(boolean) to authenticated;

-- Para el aviso diario (solo service_role): las que vencen en p_dias o menos y no se avisaron en este ciclo.
-- Las marca como avisadas hoy.
create or replace function public.reposiciones_para_avisar(p_dias integer)
returns table (user_id uuid, id_mascota integer, mascota text, id_producto integer, producto text, dias_restantes integer)
language plpgsql security definer set search_path to 'public' as $$
#variable_conflict use_column
begin
  return query
  with a as (
    select r.* from _reposiciones_base() r
    where r.dias_restantes <= p_dias and r.dias_restantes >= -7
      and (r.ultimo_aviso is null or r.ultimo_aviso < r.fecha_estimada - p_dias)
  ), marcadas as (
    update mascotas_cliente m set ultimo_aviso = (now() at time zone 'America/Argentina/Buenos_Aires')::date
    from a where m.id_mascota = a.id_mascota returning m.id_mascota
  )
  select a.user_id, a.id_mascota, a.mascota, a.id_producto, a.producto, a.dias_restantes from a
  where a.id_mascota in (select id_mascota from marcadas);
end $$;
revoke all on function public.reposiciones_para_avisar(integer) from public, anon, authenticated;
grant execute on function public.reposiciones_para_avisar(integer) to service_role;

-- Suscripción push asociada al cliente (para avisarle solo a él). Las anónimas siguen recibiendo ofertas.
alter table public.push_suscripciones add column if not exists user_id uuid references auth.users(id) on delete set null;
create index if not exists push_suscripciones_user on public.push_suscripciones (user_id);

-- ---------- Calendario de cuidados ----------
create table if not exists public.cuidados_mascota (
  id_cuidado serial primary key,
  id_mascota integer not null references public.mascotas_cliente(id_mascota) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  tipo text not null default 'otro' check (tipo in ('pipeta', 'bano', 'antiparasitario', 'vacuna', 'unas', 'otro')),
  titulo text not null check (length(trim(titulo)) between 1 and 60),
  fecha date not null,                                        -- última vez que se hizo (o la fecha del turno)
  cada_dias integer check (cada_dias between 1 and 730),      -- null: una sola vez
  recordar boolean not null default true,
  id_producto integer references public.productos(id_producto), -- ej. la pipeta que usa, para pedirla desde el aviso
  ultimo_aviso date,
  creado_en timestamptz not null default now()
);
create index if not exists cuidados_mascota_mascota on public.cuidados_mascota (id_mascota);
alter table public.cuidados_mascota enable row level security;
create policy cuidados_sel on public.cuidados_mascota for select using (user_id = auth.uid() or public.es_staff());
create policy cuidados_ins on public.cuidados_mascota for insert
  with check (user_id = auth.uid() and exists (select 1 from public.mascotas_cliente m where m.id_mascota = cuidados_mascota.id_mascota and m.user_id = auth.uid()));
create policy cuidados_upd on public.cuidados_mascota for update using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy cuidados_del on public.cuidados_mascota for delete using (user_id = auth.uid());

-- Para el aviso diario (solo service_role): cuidados con recordatorio cuya próxima fecha cae en p_dias o menos y
-- que no se avisaron en este ciclo. Los marca como avisados hoy. Próxima fecha: fecha + cada_dias (o fecha si es única).
create or replace function public.cuidados_para_avisar(p_dias integer)
returns table (user_id uuid, id_cuidado integer, mascota text, titulo text, id_producto integer, dias_restantes integer)
language plpgsql security definer set search_path to 'public' as $$
#variable_conflict use_column
declare v_hoy date := (now() at time zone 'America/Argentina/Buenos_Aires')::date;
begin
  return query
  with a as (
    select c.user_id, c.id_cuidado, m.nombre as mascota, c.titulo, c.id_producto,
           (c.fecha + coalesce(c.cada_dias, 0)) as proxima, c.ultimo_aviso
    from cuidados_mascota c join mascotas_cliente m on m.id_mascota = c.id_mascota
    where c.recordar
  ), b as (
    select a.* from a
    where a.proxima - v_hoy <= p_dias and a.proxima - v_hoy >= -3
      and (a.ultimo_aviso is null or a.ultimo_aviso < a.proxima - p_dias)
  ), marcadas as (
    update cuidados_mascota c set ultimo_aviso = v_hoy from b where c.id_cuidado = b.id_cuidado returning c.id_cuidado
  )
  select b.user_id, b.id_cuidado, b.mascota, b.titulo, b.id_producto, (b.proxima - v_hoy)::integer from b
  where b.id_cuidado in (select id_cuidado from marcadas);
end $$;
revoke all on function public.cuidados_para_avisar(integer) from public, anon, authenticated;
grant execute on function public.cuidados_para_avisar(integer) to service_role;

-- ---------- 2. Referidos ----------
create table if not exists public.codigos_referido (
  user_id uuid primary key references auth.users(id) on delete cascade,
  codigo text not null unique,
  creado_en timestamptz not null default now()
);
alter table public.codigos_referido enable row level security;
create policy codigos_sel on public.codigos_referido for select using (user_id = auth.uid() or public.es_staff());

create table if not exists public.referidos (
  id_referido serial primary key,
  referidor uuid not null references auth.users(id) on delete cascade,
  referido uuid not null unique references auth.users(id) on delete cascade,
  codigo text not null,
  id_venta_referido integer references public.ventas(id_venta),
  descuento_referido numeric not null default 0,
  premio_estado text not null default 'ESPERANDO' check (premio_estado in ('ESPERANDO', 'DISPONIBLE', 'USADO')),
  id_venta_premio integer references public.ventas(id_venta),
  descuento_premio numeric not null default 0,
  creado_en timestamptz not null default now(),
  check (referidor <> referido)
);
create index if not exists referidos_referidor on public.referidos (referidor, premio_estado);
alter table public.referidos enable row level security;
create policy referidos_sel on public.referidos for select using (referidor = auth.uid() or referido = auth.uid() or public.es_staff());

-- Código propio del cliente (lo crea la primera vez): 5 letras del nombre + 4 números, ej. LAURA4821.
create or replace function public.mi_codigo_referido()
returns text language plpgsql security definer set search_path to 'public' as $$
declare v_uid uuid := auth.uid(); v_cod text; v_base text;
begin
  if v_uid is null then raise exception 'Tenés que iniciar sesión'; end if;
  select codigo into v_cod from codigos_referido where user_id = v_uid;
  if v_cod is not null then return v_cod; end if;
  select upper(left(regexp_replace(translate(coalesce(p.nombre, split_part(u.email, '@', 1), 'DTUP'),
           'áéíóúÁÉÍÓÚñÑüÜ', 'aeiouAEIOUnNuU'), '[^A-Za-z]', '', 'g'), 5))
    into v_base from auth.users u left join perfiles p on p.id = u.id where u.id = v_uid;
  if coalesce(v_base, '') = '' then v_base := 'DTUP'; end if;
  loop
    v_cod := v_base || lpad(floor(random() * 10000)::int::text, 4, '0');
    begin
      insert into codigos_referido (user_id, codigo) values (v_uid, v_cod);
      return v_cod;
    exception when unique_violation then
      select codigo into v_cod from codigos_referido where user_id = v_uid;
      if v_cod is not null then return v_cod; end if;
    end;
  end loop;
end $$;
grant execute on function public.mi_codigo_referido() to authenticated;

create or replace function public._referido_pct()
returns numeric language sql stable security definer set search_path to 'public' as $$
  select coalesce((select nullif(valor, '')::numeric from configuracion where clave = 'referido_pct'), 10)
$$;

-- Qué descuento tendría el próximo pedido del cliente logueado: 'premio' (recomendó a alguien que ya compró)
-- o 'bienvenida' (llega con un código ajeno y nunca compró). Uno solo por pedido; el premio va primero.
create or replace function public.descuento_pedido(p_codigo text default null)
returns table (pct numeric, motivo text)
language plpgsql stable security definer set search_path to 'public' as $$
declare v_uid uuid := auth.uid(); v_pct numeric := _referido_pct(); v_dueno uuid;
begin
  if v_uid is null or v_pct <= 0 then return; end if;
  if exists (select 1 from referidos where referidor = v_uid and premio_estado = 'DISPONIBLE') then
    return query select v_pct, 'premio'::text; return;
  end if;
  select user_id into v_dueno from codigos_referido where codigo = upper(trim(coalesce(p_codigo, '')));
  if v_dueno is not null and v_dueno <> v_uid
     and not exists (select 1 from referidos where referido = v_uid)
     and not exists (select 1 from ventas v join clientes c on c.id_cliente = v.id_cliente where c.user_id = v_uid and v.estado <> 'ANULADA') then
    return query select v_pct, 'bienvenida'::text;
  end if;
end $$;
grant execute on function public.descuento_pedido(text) to authenticated;

-- crear_pedido con código de referido: igual que antes y, al final, aplica el descuento que corresponda.
drop function if exists public.crear_pedido(jsonb, integer, text);
create or replace function public.crear_pedido(p_items jsonb, p_id_medio integer, p_nota text default null, p_codigo_ref text default null)
returns integer language plpgsql security definer set search_path to 'public' as $function$
declare
  v_uid uuid := auth.uid(); v_cli integer; v_id integer; v_user text; it jsonb; prod record;
  v_cant numeric; v_precio numeric; v_imp numeric; v_total numeric := 0; v_nuevo numeric;
  v_pct numeric; v_desc numeric := 0; v_premio integer; v_dueno uuid; v_cod text;
begin
  if v_uid is null then raise exception 'Tenés que iniciar sesión para hacer un pedido'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'El carrito está vacío'; end if;
  if not exists (select 1 from public.medios_pago where id_medio = p_id_medio and activo) then raise exception 'Elegí un medio de pago válido'; end if;

  select coalesce(p.nombre, u.email) into v_user from auth.users u left join public.perfiles p on p.id = u.id where u.id = v_uid;
  select id_cliente into v_cli from public.clientes where user_id = v_uid;
  if v_cli is null then
    insert into public.clientes (nombre, email, user_id)
    select coalesce(p.nombre, u.email), u.email, u.id from auth.users u left join public.perfiles p on p.id = u.id where u.id = v_uid
    returning id_cliente into v_cli;
  end if;

  insert into public.ventas (operacion_id, id_cliente, usuario_responsable, canal, estado, id_medio_pedido, nota_pedido)
  values ('W-' || to_char(now() at time zone 'America/Argentina/Buenos_Aires','YYMMDDHH24MISS') || '-' || substr(gen_random_uuid()::text,1,4),
          v_cli, v_user, 'WEB', 'PENDIENTE', p_id_medio, nullif(trim(p_nota),''))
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

  -- Descuento por recomendación (uno por pedido): primero el premio del que recomendó, si no la bienvenida del referido.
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

  update public.ventas set subtotal = v_total, descuento_global = v_desc, total = v_total - v_desc where id_venta = v_id;
  return v_id;
end $function$;
grant execute on function public.crear_pedido(jsonb, integer, text, text) to authenticated;

-- Pedido del referido pagado o entregado → el premio del que recomendó queda disponible.
-- Pedido anulado → si era el primero del referido, la recomendación se borra (puede volver a usar un código);
-- si era el que usó el premio, el premio vuelve a estar disponible.
create or replace function public.referidos_por_estado_venta()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if new.estado in ('PAGADA', 'ENTREGADA') and old.estado not in ('PAGADA', 'ENTREGADA') then
    update referidos set premio_estado = 'DISPONIBLE' where id_venta_referido = new.id_venta and premio_estado = 'ESPERANDO';
  elsif new.estado = 'ANULADA' and old.estado <> 'ANULADA' then
    delete from referidos where id_venta_referido = new.id_venta and premio_estado <> 'USADO';
    update referidos set premio_estado = 'DISPONIBLE', id_venta_premio = null, descuento_premio = 0 where id_venta_premio = new.id_venta;
  end if;
  return new;
end $$;
drop trigger if exists ventas_referidos on public.ventas;
create trigger ventas_referidos after update of estado on public.ventas
for each row when (old.estado is distinct from new.estado) execute function public.referidos_por_estado_venta();

-- ---------- 3. Medición ----------
create table if not exists public.eventos_crecimiento (
  id bigserial primary key,
  tipo text not null check (tipo in ('compartir_compra', 'compartir_oferta', 'compartir_codigo', 'visita_ref',
                                     'repetir_pedido', 'aviso_reposicion', 'click_reposicion', 'aviso_cuidado')),
  user_id uuid default auth.uid(),
  id_producto integer,
  codigo text,
  creado_en timestamptz not null default now()
);
create index if not exists eventos_crecimiento_tipo on public.eventos_crecimiento (tipo, creado_en);
alter table public.eventos_crecimiento enable row level security;
create policy eventos_sel on public.eventos_crecimiento for select using (public.es_staff());

-- La tienda registra eventos por acá (también sin cuenta). aviso_reposicion lo registra solo el servidor.
create or replace function public.registrar_evento(p_tipo text, p_id_producto integer default null, p_codigo text default null)
returns void language plpgsql security definer set search_path to 'public' as $$
begin
  if p_tipo not in ('compartir_compra', 'compartir_oferta', 'compartir_codigo', 'visita_ref', 'repetir_pedido', 'click_reposicion') then
    raise exception 'Evento inválido';
  end if;
  insert into eventos_crecimiento (tipo, user_id, id_producto, codigo)
  values (p_tipo, auth.uid(), p_id_producto, left(upper(trim(p_codigo)), 20));
end $$;
grant execute on function public.registrar_evento(text, integer, text) to anon, authenticated;

-- Resumen para el panel (solo personal): últimos p_dias días.
create or replace function public.metricas_crecimiento(p_dias integer default 30)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
declare v_desde timestamptz := now() - make_interval(days => p_dias); r jsonb;
begin
  if not public.es_staff() then raise exception 'No autorizado'; end if;
  select jsonb_build_object(
    'eventos', coalesce((select jsonb_object_agg(tipo, n) from (select tipo, count(*) n from eventos_crecimiento where creado_en >= v_desde group by tipo) e), '{}'::jsonb),
    'referidos_nuevos', (select count(*) from referidos where creado_en >= v_desde),
    'referidos_que_pagaron', (select count(*) from referidos r join ventas v on v.id_venta = r.id_venta_referido
                              where r.creado_en >= v_desde and v.estado in ('PAGADA', 'ENTREGADA')),
    'ventas_referidos', (select coalesce(sum(v.total), 0) from referidos r join ventas v on v.id_venta = r.id_venta_referido
                         where r.creado_en >= v_desde and v.estado in ('PAGADA', 'ENTREGADA')),
    'descuentos_dados', (select coalesce(sum(descuento_referido), 0) from referidos where creado_en >= v_desde)
                      + (select coalesce(sum(r.descuento_premio), 0) from referidos r join ventas v on v.id_venta = r.id_venta_premio where v.fecha_venta >= v_desde),
    'premios_disponibles', (select count(*) from referidos where premio_estado = 'DISPONIBLE'),
    'clientes_con_compra', (select count(distinct id_cliente) from ventas where canal = 'WEB' and estado <> 'ANULADA' and fecha_venta >= v_desde),
    'clientes_que_repiten', (select count(*) from (select id_cliente from ventas where canal = 'WEB' and estado <> 'ANULADA'
                             group by id_cliente having count(*) >= 2 and max(fecha_venta) >= v_desde) x),
    'mascotas', (select count(*) from mascotas_cliente),
    'clientes_con_mascota', (select count(distinct user_id) from mascotas_cliente),
    'cuidados', (select count(*) from cuidados_mascota),
    'cuidados_con_recordatorio', (select count(*) from cuidados_mascota where recordar)
  ) into r;
  return r;
end $$;
grant execute on function public.metricas_crecimiento(integer) to authenticated;

-- Listado de recomendaciones para el panel (solo personal), con nombres.
create or replace function public.lista_referidos()
returns table (id_referido integer, creado_en timestamptz, codigo text, referidor text, referido text,
               id_venta_referido integer, estado_venta text, descuento_referido numeric,
               premio_estado text, id_venta_premio integer, descuento_premio numeric)
language sql stable security definer set search_path to 'public' as $$
  select r.id_referido, r.creado_en, r.codigo,
         coalesce(p1.nombre, u1.email)::text, coalesce(p2.nombre, u2.email)::text,
         r.id_venta_referido, v.estado::text, r.descuento_referido, r.premio_estado, r.id_venta_premio, r.descuento_premio
  from referidos r
  left join perfiles p1 on p1.id = r.referidor left join auth.users u1 on u1.id = r.referidor
  left join perfiles p2 on p2.id = r.referido left join auth.users u2 on u2.id = r.referido
  left join ventas v on v.id_venta = r.id_venta_referido
  where public.es_staff()
  order by r.id_referido desc
$$;
grant execute on function public.lista_referidos() to authenticated;
