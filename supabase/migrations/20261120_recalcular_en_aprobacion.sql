-- 20261120_recalcular_en_aprobacion.sql
-- Unifica el efecto costo al aprobar/vincular comprobantes con el cálculo único que ya usan las vistas.
--
-- Problema que corrige:
--   1) resolver_comprobante y aplicar_costos_comprobantes escribían precios.costo_unitario con el costo
--      del renglón (sin IVA) y no tocaban productos.costo_base ni los precios: la vista Producto (que
--      calcula desde costo_base) no reflejaba el costo aprobado.
--   2) v_costos_bajaron y v_costos_subieron comparaban el costo del documento contra precios.costo_unitario,
--      que ahora guarda el Total Y (con IVA y percepciones) => TODOS los comprobantes aparecían como "baja"
--      (-17,4% por el IVA 21%).
--
-- Regla (idéntica a lib/calculos-costos.ts + lib/reglas-precios.ts; no reimplementar distinto):
--   X = costo_base (sin descuento, sin IVA, sin percepciones)
--   Y = X − X·D% + X·IVA% + X·IB% + X·PI%
--   público = ceil(Y·(1+margen%)/100)·100   ·   reventa = ceil(público·87|93%/100)·100
--   margen de margenes_categoria (fila "No", o x<cantidad>/tipo si es fracción)
--   hijo fraccionado: costo_base = Y del padre / contenido × fracción (con el margen x<cantidad>/tipo)

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. Normalizador de categorías: sin tildes, minúsculas, sin la "s" final
--    (ARTÍCULOS = ARTICULOS = articulo, Alimentos = alimentos).
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.norm_cat(t text)
returns text
language sql
immutable
as $function$
  select regexp_replace(
           lower(translate(coalesce(t, ''), 'áéíóúüÁÉÍÓÚÜ', 'aeiouuAEIOUU')),
           's$', ''
         );
$function$;

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. Recalcula Total Y y precios de un producto y, si es un padre fraccionado,
--    también de sus hijos. No escribe si no hay costo base o no hay margen.
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.recalcular_producto(p_id integer)
returns numeric
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  p      record;
  v_x    numeric;
  v_y    numeric;
  v_m    numeric;
  v_cat  text;
  v_pres text;
  v_iva  numeric;
  v_pub  numeric;
  v_rev  numeric;
  h      record;
  v_c    numeric;
  v_mh   numeric;
  v_ph   numeric;
  v_rh   numeric;
begin
  select * into p from productos where id_producto = p_id;
  if not found then return null; end if;

  v_x   := coalesce(p.costo_base, 0);
  v_cat := norm_cat(p.categoria);
  if v_x <= 0 then return 0; end if;

  if p.id_producto_padre is not null then
    -- Hijo: su Total ya viene prorrateado del padre (Y padre / contenido × fracción).
    v_y := round(v_x, 2);
  else
    v_iva := coalesce(p.iva_pct, case when p.tiene_iva then 21 else 0 end);
    v_y := round(v_x * (1 - coalesce(p.descuento_pct, 0) / 100
                          + v_iva / 100
                          + coalesce(p.percepcion_pct, 0) / 100
                          + coalesce(p.retencion_pct, 0) / 100), 2);
  end if;
  if v_y <= 0 then return 0; end if;

  -- Margen: entero -> fila "No"; fraccionado -> x<cantidad> y, si no existe, su tipo.
  v_m := null;
  if coalesce(p.es_fraccion, false) then
    if p.cantidad_fraccion is not null and p.cantidad_fraccion > 0 then
      v_pres := 'x' || (p.cantidad_fraccion::text);
      select margen into v_m
        from margenes_categoria
       where norm_cat(categoria) = v_cat
         and lower(trim(presentacion)) = lower(v_pres)
       limit 1;
    end if;
    if v_m is null and nullif(trim(coalesce(p.tipo_fraccion, '')), '') is not null then
      select margen into v_m
        from margenes_categoria
       where norm_cat(categoria) = v_cat
         and lower(trim(presentacion)) = lower(trim(p.tipo_fraccion))
       limit 1;
    end if;
  else
    select margen into v_m
      from margenes_categoria
     where norm_cat(categoria) = v_cat and presentacion = 'No'
     limit 1;
  end if;

  if v_m is not null then
    v_pub := ceil(round(v_y * (1 + v_m / 100), 6) / 100) * 100;
    v_rev := ceil(round(v_pub * (case when v_cat = 'articulo' then 87 else 93 end) / 100, 6) / 100) * 100;
    update precios
       set costo_unitario = v_y, precio_publico = v_pub, precio_reventa = v_rev, fecha_actualizacion = now()
     where id_producto = p_id;
    if not found then
      insert into precios (id_producto, costo_unitario, precio_publico, precio_reventa)
      values (p_id, v_y, v_pub, v_rev);
    end if;
  else
    update precios set costo_unitario = v_y, fecha_actualizacion = now() where id_producto = p_id;
    if not found then
      insert into precios (id_producto, costo_unitario) values (p_id, v_y);
    end if;
  end if;

  -- Hijos fraccionados: Total del padre / contenido × fracción; precio con el margen del hijo.
  if p.cantidad_fraccion is not null and p.cantidad_fraccion > 0 then
    for h in
      select id_producto, categoria, tipo_fraccion, cantidad_fraccion
        from productos
       where id_producto_padre = p_id
    loop
      if coalesce(h.cantidad_fraccion, 0) > 0 then
        v_c := round(v_y / p.cantidad_fraccion * h.cantidad_fraccion, 2);
        update productos set costo_base = v_c where id_producto = h.id_producto;

        v_mh := null;
        v_pres := 'x' || (h.cantidad_fraccion::text);
        select margen into v_mh
          from margenes_categoria
         where norm_cat(categoria) = norm_cat(h.categoria)
           and lower(trim(presentacion)) = lower(v_pres)
         limit 1;
        if v_mh is null and nullif(trim(coalesce(h.tipo_fraccion, '')), '') is not null then
          select margen into v_mh
            from margenes_categoria
           where norm_cat(categoria) = norm_cat(h.categoria)
             and lower(trim(presentacion)) = lower(trim(h.tipo_fraccion))
           limit 1;
        end if;

        if v_mh is not null then
          v_ph := ceil(round(v_c * (1 + v_mh / 100), 6) / 100) * 100;
          v_rh := ceil(round(v_ph * (case when norm_cat(h.categoria) = 'articulo' then 87 else 93 end) / 100, 6) / 100) * 100;
          update precios
             set costo_unitario = v_c, precio_publico = v_ph, precio_reventa = v_rh, fecha_actualizacion = now()
           where id_producto = h.id_producto;
          if not found then
            insert into precios (id_producto, costo_unitario, precio_publico, precio_reventa)
            values (h.id_producto, v_c, v_ph, v_rh);
          end if;
        else
          update precios set costo_unitario = v_c, fecha_actualizacion = now() where id_producto = h.id_producto;
        end if;
      end if;
    end loop;
  end if;

  return v_y;
end $function$;

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. Avisos de costo: comparar contra X (costo_base), no contra el Total Y.
--    Mismas columnas y mismos filtros que en producción.
-- ─────────────────────────────────────────────────────────────────────────────
create or replace view public.v_costos_bajaron with (security_invoker = true) as
with docs as (
  select id_producto, 'comprobante'::text as fuente, numero_comprobante::text as documento, proveedor::text as proveedor,
         fecha_comprobante as fecha, costo_comprobante as costo, descuento_pct
  from public.v_costos_comprobante
  union all
  ( select distinct on (h.id_producto) h.id_producto, 'lista'::text, (h.numero_documento)::text, (pv.razon_social)::text,
           h.fecha_documento, h.precio_unitario, h.descuento_pct
    from public.historial_costos_producto h join public.proveedores pv using (id_proveedor)
    where (h.tipo_fuente)::text = 'lista'::text
    order by h.id_producto, h.fecha_documento desc, h.id_historial desc)
  union all
  ( select distinct on (hc.id_producto) hc.id_producto, 'lista'::text, substr((hc.origen_cambio)::text, 7), null::text,
           (hc.fecha_registro)::date, hc.costo_nuevo, 0::numeric
    from public.historial_costos hc
    where (hc.origen_cambio)::text ~~ 'LISTA %'::text
      and not exists (select 1 from public.historial_costos_producto h2 where h2.id_producto = hc.id_producto and (h2.tipo_fuente)::text = 'lista'::text)
    order by hc.id_producto, hc.id_historial desc)
), ultimo as (
  select distinct on (docs.id_producto) docs.id_producto, docs.fuente, docs.documento, docs.proveedor, docs.fecha, docs.costo, docs.descuento_pct
  from docs
  order by docs.id_producto, docs.fecha desc, docs.fuente
)
select u.id_producto, u.fuente, u.documento, u.proveedor, u.fecha, round(u.costo, 2) as costo,
       x.actual as costo_actual,
       round((((u.costo / x.actual) - (1)::numeric) * (100)::numeric), 1) as variacion_pct,
       u.descuento_pct
from ultimo u
join public.precios pr using (id_producto)
join public.productos p using (id_producto)
cross join lateral (select coalesce(p.costo_base, pr.costo_unitario, 0::numeric)::numeric(12,2) as actual) x
where x.actual > 0::numeric and u.costo > 0::numeric and u.costo < (x.actual * 0.999)
  and not exists (select 1 from public.costos_baja_decision d
                  where d.id_producto = u.id_producto and d.fecha_fuente = u.fecha and d.costo_fuente = round(u.costo, 2));

create or replace view public.v_costos_subieron with (security_invoker = true) as
with docs as (
  select id_producto, 'comprobante'::text as fuente, numero_comprobante::text as documento, proveedor::text as proveedor,
         fecha_comprobante as fecha, costo_comprobante as costo, descuento_pct
  from public.v_costos_comprobante
  union all
  ( select distinct on (h.id_producto) h.id_producto, 'lista'::text, (h.numero_documento)::text, (pv.razon_social)::text,
           h.fecha_documento, h.precio_unitario, h.descuento_pct
    from public.historial_costos_producto h join public.proveedores pv using (id_proveedor)
    where (h.tipo_fuente)::text = 'lista'::text
    order by h.id_producto, h.fecha_documento desc, h.id_historial desc)
), ultimo as (
  select distinct on (docs.id_producto) docs.id_producto, docs.fuente, docs.documento, docs.proveedor, docs.fecha, docs.costo, docs.descuento_pct
  from docs
  order by docs.id_producto, docs.fecha desc, docs.fuente
)
select u.id_producto, u.fuente, u.documento, u.proveedor, u.fecha, round(u.costo, 2) as costo,
       x.actual as costo_actual,
       round((((u.costo / x.actual) - (1)::numeric) * (100)::numeric), 1) as variacion_pct,
       u.descuento_pct
from ultimo u
join public.precios pr using (id_producto)
join public.productos p using (id_producto)
cross join lateral (select coalesce(p.costo_base, pr.costo_unitario, 0::numeric)::numeric(12,2) as actual) x
where x.actual > 0::numeric and u.costo > (x.actual * 1.001)
  and not exists (select 1 from public.costos_baja_decision d
                  where d.id_producto = u.id_producto and d.fecha_fuente = u.fecha and d.costo_fuente = round(u.costo, 2));

-- ─────────────────────────────────────────────────────────────────────────────
-- 4. Aprobar/revisar: al aprobar con "Aplica costos", el costo del renglón pasa a
--    ser X (costo_base) y se recalculan Total Y y precios (también los hijos).
--    Misma firma (6 parámetros, p_costo al final) y mismo estado/confirmación.
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.resolver_comprobante(
  p_id integer,
  p_accion text,
  p_nota text default null::text,
  p_cta_cte boolean default null::boolean,
  p_stock boolean default null::boolean,
  p_costo boolean default null::boolean
) returns text
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_user text;
  v_estado text;
  v_ant numeric;
  v_c int := 0;
  r record;
begin
  if not public.es_admin() then raise exception 'No autorizado'; end if;
  if p_accion not in ('APROBAR','REVISAR') then raise exception 'Accion invalida'; end if;
  select estado into v_estado from comprobantes_compra where id_comprobante = p_id for update;
  if not found then raise exception 'Comprobante inexistente'; end if;
  if v_estado not in ('CARGADO','REVISAR','BORRADOR') then raise exception 'El comprobante ya esta en estado %', v_estado; end if;
  select coalesce(nombre, auth.uid()::text) into v_user from perfiles where id = auth.uid();
  update comprobantes_compra
     set estado = case when p_accion = 'APROBAR' then 'APROBADO' else 'REVISAR' end,
         nota_revision = nullif(trim(coalesce(p_nota, '')), ''),
         imputa_cta_cte = coalesce(p_cta_cte, imputa_cta_cte),
         imputa_stock = coalesce(p_stock, imputa_stock),
         imputa_costo = coalesce(p_costo, imputa_costo),
         aprobado_por = case when p_accion = 'APROBAR' then v_user else aprobado_por end,
         fecha_aprobacion = case when p_accion = 'APROBAR' then now() else fecha_aprobacion end
   where id_comprobante = p_id;

  if p_accion = 'APROBAR' and coalesce(p_costo, coalesce((select imputa_costo from comprobantes_compra where id_comprobante = p_id), true)) then
    for r in
      select distinct on (i.id_producto) i.id_producto,
             round(i.importe_total / nullif(i.cantidad, 0) / nullif(i.factor_unidad, 0), 2) as costo_comprobante
        from items_compra i
        join comprobantes_compra c using (id_comprobante)
        join productos p on p.id_producto = i.id_producto
       where i.id_comprobante = p_id
         and i.id_producto is not null and i.cantidad > 0 and i.importe_total > 0
         and c.tipo_comprobante !~~* 'NOTA_%'
         and i.importe_total / i.cantidad >= 5
       order by i.id_producto, i.id_item desc
    loop
      select nullif(costo_base, 0) into v_ant from productos where id_producto = r.id_producto;
      if v_ant is distinct from r.costo_comprobante then
        update productos set costo_base = r.costo_comprobante where id_producto = r.id_producto;
        perform recalcular_producto(r.id_producto);
        insert into historial_costos (id_producto, costo_anterior, costo_nuevo, origen_cambio, usuario_responsable)
          values (r.id_producto, coalesce(v_ant, 0), r.costo_comprobante,
                  'COMPRA ' || (select numero_comprobante from comprobantes_compra where id_comprobante = p_id), v_user);
        v_c := v_c + 1;
      end if;
    end loop;
    -- jsonb, NO timestamp
    update comprobantes_compra
       set confirmacion_costos = jsonb_build_object('aplicado', true, 'fecha', now(), 'usuario', v_user, 'productos', v_c)
     where id_comprobante = p_id
       and (confirmacion_costos is null or confirmacion_costos = 'null'::jsonb);
  end if;

  return case when p_accion = 'APROBAR' then 'APROBADO' else 'REVISAR' end;
end $function$;

-- ─────────────────────────────────────────────────────────────────────────────
-- 5. Vincular/confirmar costos: solo aplica si sube (o si no había costo).
--    Compara contra X (costo_base) y recalcula Y + precios (también los hijos).
-- ─────────────────────────────────────────────────────────────────────────────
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
begin
  if not (public.es_admin() or public.tiene_permiso('productos.costos')) then raise exception 'No autorizado'; end if;
  select coalesce(nombre, auth.uid()::text) into v_user from perfiles where id = auth.uid();
  for r in select * from public.v_costos_comprobante where id_producto = any(p_productos) loop
    select coalesce(costo_base, 0) into v_ant from productos where id_producto = r.id_producto;
    if not found then
      continue;
    end if;
    if v_ant = 0 or r.costo_comprobante > v_ant then
      update productos set costo_base = r.costo_comprobante where id_producto = r.id_producto;
      perform recalcular_producto(r.id_producto);
      insert into historial_costos (id_producto, costo_anterior, costo_nuevo, origen_cambio, usuario_responsable)
        values (r.id_producto, v_ant, r.costo_comprobante, 'COMPRA ' || r.numero_comprobante, v_user);
      v_n := v_n + 1;
    end if; -- igual o menor: si baja, se confirma desde v_costos_bajaron
  end loop;
  return v_n;
end $function$;
