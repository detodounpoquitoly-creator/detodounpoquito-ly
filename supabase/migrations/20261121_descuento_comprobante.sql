-- 20261121_descuento_comprobante.sql
-- Descuento del renglón: X = precio_unitario / factor_unidad (BRUTO, sin descuento)
-- y D% = 1 − importe_total / (cantidad · precio_unitario).
--
-- Problema que corrige:
--   productos.costo_base ya guarda el BRUTO (X), pero productos.descuento_pct quedaba en 0
--   en los productos que compran con descuento por renglón, así que el Total Y no restaba
--   ese descuento y los precios quedaban entre 2% y 22% arriba. Eran ~100 productos de 10
--   proveedores (Nestlé 24, VitalCrops 19, Balros 17, Vigil 15, Mascotas 5, Urquiza 5,
--   Dab 2, Iriarte 2, Alisan 1, MasBalanceadis 1), con descuentos de 2% a 22%.
--   Verificado contra producción el 21/11: de los 117 productos cuyo último renglón trae
--   descuento, 99 tienen costo_base = bruto (les falta solo el D%), 1 quedó con el neto
--   (se le pasa al bruto para no descontar dos veces) y 17 tienen el costo de otra fuente
--   (una lista más nueva o sin costo): esos NO se tocan.
--
-- Regla (idéntica a lib/calculos-costos.ts; no reimplementar distinto):
--   X = costo_base (sin descuento, sin IVA, sin percepciones)
--   Y = X − X·D% + X·IVA% + X·IB% + X·PI%
--   público = ceil(Y·(1+margen%)/100)·100   ·   reventa = ceil(público·87|93%/100)·100
--
-- ORDEN DE APLICACIÓN: DESPUÉS de 20261120_recalcular_en_aprobacion.sql (usa recalcular_producto).
-- Efecto: esos productos bajan entre 2% y 22% el Total Y y los precios (ceil a centena).
-- Este archivo lo corre Ly en el SQL Editor (no se aplica desde la web).

do $$
begin
  if to_regprocedure('public.recalcular_producto(integer)') is null then
    raise exception 'Falta recalcular_producto: correr antes 20261120_recalcular_en_aprobacion.sql';
  end if;
end $$;

-- >>> SECCIONES 1 y 2 DESACTIVADAS (backfill HISTÓRICO sobre items_compra, productos e historial_costos).
-- >>> No se ejecutan sin confirmación explícita de Ly. Por defecto el descuento aplica a futuro
-- >>> (resolver_comprobante / aplicar_costos_comprobantes ya guardan costo_base bruto y descuento_pct).
-- >>> Para activarlas, quitar este bloque de comentario con esa confirmación.
/*
-- ─────────────────────────────────────────────────────────────────────────────
-- 1. Descuento por renglón derivado del importe (idempotente: solo llena los que están en 0
--    y solo si el importe realmente está descontado). El descuento que ya venía del OCR
--    (descuento_pct > 0) no se toca. Se descartan los descuentos mayores a 40% (basura de OCR).
-- ─────────────────────────────────────────────────────────────────────────────
update public.items_compra i
   set descuento_pct = round((1 - i.importe_total / nullif(i.precio_unitario * i.cantidad, 0)) * 100, 2)
 where i.descuento_pct = 0
   and i.precio_unitario > 0
   and i.cantidad > 0
   and i.importe_total > 0
   and i.importe_total < i.precio_unitario * i.cantidad          -- hay descuento de verdad (si el importe es mayor, no tocar: puede traer otro recargo)
   and (1 - i.importe_total / nullif(i.precio_unitario * i.cantidad, 0)) > 0.0005
   and (1 - i.importe_total / nullif(i.precio_unitario * i.cantidad, 0)) <= 0.40;

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. Backfill: a esos productos les falta el D% (descuento_pct = 0), así que el Total Y
--    sale sin restar el descuento y los precios quedan 2%-22% arriba.
--    Se toca solo si:
--      - el producto no tiene descuento cargado (descuento_pct = 0), y
--      - el descuento del renglón es sano (0,01% < D% <= 40%: por encima es basura de OCR), y
--      - el costo del producto es el de ese renglón: coincide con el BRUTO (X) o con el NETO.
--    Si coincide con el bruto (lo normal: 99 de los ~117) solo se agrega el D%.
--    Si coincide con el neto (quedó guardado con el descuento aplicado) además se pasa a
--    guardar el bruto en costo_base, para no descontar dos veces.
--    Los productos cuyo costo viene de otra fuente (una lista más nueva, o sin costo) NO se tocan.
-- ─────────────────────────────────────────────────────────────────────────────
drop table if exists tmp_desc_renglon;
create temp table tmp_desc_renglon as
select distinct on (i.id_producto)
       i.id_producto,
       i.id_item,
       round(i.precio_unitario / coalesce(nullif(i.factor_unidad, 0), 1), 2) as x_bruto,
       round((1 - i.importe_total / nullif(i.precio_unitario * i.cantidad, 0)) * 100, 2) as d_pct,
       round(i.importe_total / nullif(i.cantidad, 0) / coalesce(nullif(i.factor_unidad, 0), 1), 2) as neto
  from public.items_compra i
  join public.comprobantes_compra c using (id_comprobante)
 where c.estado::text = 'APROBADO'::text
   and c.tipo_comprobante::text !~~* 'NOTA_%'::text
   and i.id_producto is not null
   and i.cantidad > 0
   and i.importe_total > 0
   and i.precio_unitario > 0
   and i.importe_total / i.cantidad >= 5::numeric
   and (1 - i.importe_total / nullif(i.precio_unitario * i.cantidad, 0)) > 0.0005
   and (1 - i.importe_total / nullif(i.precio_unitario * i.cantidad, 0)) <= 0.40
 order by i.id_producto, c.fecha_comprobante desc, i.id_item desc;

do $$
declare
  r record;
  v_ant numeric;
  v_y   numeric;
  v_n   int := 0;
  v_con numeric := 0;
begin
  for r in
    select t.*
      from tmp_desc_renglon t
      join public.productos p on p.id_producto = t.id_producto
     where coalesce(p.descuento_pct, 0) = 0
       and coalesce(t.d_pct, 0) > 0.01
       and coalesce(p.costo_base, 0) > 0
  loop
    select coalesce(costo_base, 0) into v_ant from public.productos where id_producto = r.id_producto;

    if abs(v_ant - r.x_bruto) <= greatest(0.02, r.x_bruto * 0.01) then
      -- El costo ya es el bruto: solo falta cargar el descuento.
      update public.productos set descuento_pct = r.d_pct where id_producto = r.id_producto;
    elsif abs(v_ant - r.neto) <= greatest(0.02, r.neto * 0.01) then
      -- Quedó guardado el neto (con el descuento aplicado): pasa a ser el bruto + D%.
      update public.productos set costo_base = r.x_bruto, descuento_pct = r.d_pct where id_producto = r.id_producto;
      v_con := v_con + 1;
    else
      continue;   -- el costo viene de otra fuente: no se toca
    end if;

    v_y := public.recalcular_producto(r.id_producto);

    insert into public.historial_costos (id_producto, costo_anterior, costo_nuevo, origen_cambio, usuario_responsable)
    values (r.id_producto, v_ant, r.x_bruto,
            'DESCUENTO RENGLON ' || (select numero_comprobante
                                       from public.comprobantes_compra c
                                       join public.items_compra i on i.id_comprobante = c.id_comprobante
                                      where i.id_item = r.id_item),
            'migracion 20261121');

    raise notice 'producto %: X % (D%% %), Y %, precios recalculados',
                 r.id_producto, r.x_bruto, r.d_pct, v_y;
    v_n := v_n + 1;
  end loop;
  raise notice 'Backfill descuento por renglón: % productos recalculados (% con el costo pasado al bruto).', v_n, v_con;
end $$;

drop table if exists tmp_desc_renglon;

*/

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. Avisos: comparar contra el costo EFECTIVO del producto.
--      - comprobante: el renglón ya viene con descuento => comparar contra X·(1−D%)
--      - lista: el precio de lista es bruto => comparar contra X
--    Además se agrega costo_base (X) para poder ver el bruto en la pantalla de Costos.
--    Misma columnas y filtros que en producción (incluye descuento_pct y el >= 5).
--    IMPORTANTE: se tiran y recrean (no CREATE OR REPLACE) porque PostgreSQL no deja
--    cambiar el tipo de una columna de vista (costo_actual es numeric(12,2) en las de
--    avisos y numeric en la de comprobantes). Primero se borran las que dependen.
-- ─────────────────────────────────────────────────────────────────────────────
drop view if exists public.v_costos_subieron;
drop view if exists public.v_costos_bajaron;
drop view if exists public.v_costos_comprobante;

create view public.v_costos_comprobante as
SELECT DISTINCT ON (i.id_producto)
    i.id_producto,
    p.nombre,
    pv.razon_social AS proveedor,
    c.numero_comprobante,
    c.fecha_comprobante,
    c.id_comprobante,
    i.id_item,
    round(i.importe_total / NULLIF(i.cantidad, 0::numeric) / i.factor_unidad, 2) AS costo_comprobante,
    COALESCE(p.costo_base, pr.costo_unitario, 0::numeric) AS costo_actual,
    i.descuento_pct,
    COALESCE(p.costo_base, pr.costo_unitario, 0::numeric) AS costo_base,
    round(i.precio_unitario / coalesce(nullif(i.factor_unidad, 0), 1), 2) AS costo_comprobante_bruto,
    round(COALESCE(p.costo_base, pr.costo_unitario, 0::numeric)
          * (1 - coalesce(p.descuento_pct, 0) / 100), 2) AS costo_actual_efectivo
FROM items_compra i
JOIN comprobantes_compra c USING (id_comprobante)
JOIN proveedores pv ON pv.id_proveedor = c.id_proveedor
JOIN productos p ON p.id_producto = i.id_producto
LEFT JOIN precios pr ON pr.id_producto = i.id_producto
WHERE c.estado::text = 'APROBADO'::text
  AND i.id_producto IS NOT NULL
  AND i.cantidad > 0::numeric
  AND i.importe_total > 0::numeric
  AND c.tipo_comprobante::text !~~* 'NOTA_%'::text
  AND (i.importe_total / i.cantidad) >= 5::numeric
ORDER BY i.id_producto, c.fecha_comprobante DESC, i.id_item DESC;

create view public.v_costos_bajaron with (security_invoker = true) as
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
       x.actual::numeric(12,2) as costo_actual,
       round((((u.costo / x.actual) - (1)::numeric) * (100)::numeric), 1) as variacion_pct,
       u.descuento_pct
from ultimo u
join public.precios pr using (id_producto)
join public.productos p using (id_producto)
cross join lateral (select case
                             when u.fuente = 'comprobante'
                             then round(coalesce(p.costo_base, pr.costo_unitario, 0)::numeric(12,2)
                                        * (1 - coalesce(p.descuento_pct, 0) / 100), 2)
                             else coalesce(p.costo_base, pr.costo_unitario, 0)::numeric(12,2)
                           end as actual) x
where x.actual > 0::numeric and u.costo > 0::numeric and u.costo < (x.actual * 0.999)
  and not exists (select 1 from public.costos_baja_decision d
                  where d.id_producto = u.id_producto and d.fecha_fuente = u.fecha and d.costo_fuente = round(u.costo, 2));

create view public.v_costos_subieron with (security_invoker = true) as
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
       x.actual::numeric(12,2) as costo_actual,
       round((((u.costo / x.actual) - (1)::numeric) * (100)::numeric), 1) as variacion_pct,
       u.descuento_pct
from ultimo u
join public.precios pr using (id_producto)
join public.productos p using (id_producto)
cross join lateral (select case
                             when u.fuente = 'comprobante'
                             then round(coalesce(p.costo_base, pr.costo_unitario, 0)::numeric(12,2)
                                        * (1 - coalesce(p.descuento_pct, 0) / 100), 2)
                             else coalesce(p.costo_base, pr.costo_unitario, 0)::numeric(12,2)
                           end as actual) x
where x.actual > 0::numeric and u.costo > (x.actual * 1.001)
  and not exists (select 1 from public.costos_baja_decision d
                  where d.id_producto = u.id_producto and d.fecha_fuente = u.fecha and d.costo_fuente = round(u.costo, 2));

-- Permisos: al tirar y recrear las vistas se pierden los grants. NO se le da acceso a
-- anon (v_costos_comprobante corre con los permisos del dueño, vería todo).
grant select on public.v_costos_comprobante to authenticated, service_role;
grant select on public.v_costos_bajaron to authenticated, service_role;
grant select on public.v_costos_subieron to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────
-- 4. Al aprobar con "Aplica costos": el renglón ahora aporta X (bruto) y D%.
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
  v_ant_d numeric;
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
      select distinct on (i.id_producto) i.id_producto, i.id_item,
             round(i.precio_unitario / coalesce(nullif(i.factor_unidad, 0), 1), 2) as x_bruto,
             round((1 - i.importe_total / nullif(i.precio_unitario * i.cantidad, 0)) * 100, 2) as d_pct,
             round(i.importe_total / nullif(i.cantidad, 0) / coalesce(nullif(i.factor_unidad, 0), 1), 2) as neto
        from items_compra i
        join comprobantes_compra c using (id_comprobante)
        join productos p on p.id_producto = i.id_producto
       where i.id_comprobante = p_id
         and i.id_producto is not null and i.cantidad > 0 and i.importe_total > 0 and i.precio_unitario > 0
         and c.tipo_comprobante !~~* 'NOTA_%'
         and i.importe_total / i.cantidad >= 5
       order by i.id_producto, i.id_item desc
    loop
      select nullif(costo_base, 0), descuento_pct into v_ant, v_ant_d from productos where id_producto = r.id_producto;
      if v_ant is distinct from r.x_bruto or coalesce(v_ant_d, 0) is distinct from coalesce(r.d_pct, 0) then
        update productos
           set costo_base = r.x_bruto,
               descuento_pct = case when coalesce(r.d_pct, 0) > 0 and coalesce(r.d_pct, 0) <= 40 then r.d_pct else descuento_pct end
         where id_producto = r.id_producto;
        perform recalcular_producto(r.id_producto);
        insert into historial_costos (id_producto, costo_anterior, costo_nuevo, origen_cambio, usuario_responsable)
          values (r.id_producto, coalesce(v_ant, 0), r.x_bruto,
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
--    Compara el neto del renglón contra el neto esperado del producto X·(1−D%)
--    y escribe X (bruto) + D% del renglón, y recalcula Y + precios + hijos.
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

-- ─────────────────────────────────────────────────────────────────────────────
-- Verificación (copiar y correr después de aplicar):
--   select id_producto, nombre, costo_base, descuento_pct, iva_pct, percepcion_pct, retencion_pct
--     from productos where descuento_pct > 0 order by id_producto;
--   select * from historial_costos where origen_cambio like 'DESCUENTO RENGLON %' order by id_historial desc limit 20;
--   select id_producto, nombre, costo_comprobante, costo_base, costo_comprobante_bruto,
--          costo_actual_efectivo, descuento_pct from v_costos_comprobante
--     where descuento_pct > 0 order by nombre limit 40;
-- ─────────────────────────────────────────────────────────────────────────────
