-- Descuento de la lista y de los comprobantes visible en los avisos de costo (bajas/alzas).
-- Antes el importador guardaba solo el costo neto (ya con descuento) y el descuento se perdía.
-- Solo agrega columnas: no cambia costos, precios ni decisiones existentes (costos_baja_decision).

alter table public.historial_costos_producto add column if not exists descuento_pct numeric(5,2) not null default 0;

-- Comprobantes: importe_total ya es neto de descuento; se expone el % para mostrarlo.
create or replace view public.v_costos_comprobante as
 SELECT DISTINCT ON (i.id_producto) i.id_producto,
    p.nombre,
    pv.razon_social AS proveedor,
    c.numero_comprobante,
    c.fecha_comprobante,
    c.id_comprobante,
    i.id_item,
    round(i.importe_total / NULLIF(i.cantidad, 0::numeric) / i.factor_unidad, 2) AS costo_comprobante,
    COALESCE(pr.costo_unitario, 0::numeric) AS costo_actual,
    i.descuento_pct
   FROM items_compra i
     JOIN comprobantes_compra c USING (id_comprobante)
     JOIN proveedores pv ON pv.id_proveedor = c.id_proveedor
     JOIN productos p ON p.id_producto = i.id_producto
     LEFT JOIN precios pr ON pr.id_producto = i.id_producto
  WHERE c.estado::text = 'APROBADO'::text AND i.id_producto IS NOT NULL AND i.cantidad > 0::numeric AND i.importe_total > 0::numeric AND c.tipo_comprobante::text !~~* 'NOTA_%'::text AND (i.importe_total / i.cantidad) >= 5::numeric
  ORDER BY i.id_producto, c.fecha_comprobante DESC, i.id_item DESC;

create or replace view public.v_costos_bajaron with (security_invoker = true) as
with docs as (
  select id_producto, 'comprobante'::text as fuente, numero_comprobante::text as documento, proveedor::text as proveedor,
         fecha_comprobante as fecha, costo_comprobante as costo, descuento_pct
  from v_costos_comprobante
  union all
  ( select distinct on (h.id_producto) h.id_producto, 'lista'::text, (h.numero_documento)::text, (pv.razon_social)::text,
           h.fecha_documento, h.precio_unitario, h.descuento_pct
    from historial_costos_producto h join proveedores pv using (id_proveedor)
    where (h.tipo_fuente)::text = 'lista'::text
    order by h.id_producto, h.fecha_documento desc, h.id_historial desc)
  union all
  ( select distinct on (hc.id_producto) hc.id_producto, 'lista'::text, substr((hc.origen_cambio)::text, 7), null::text,
           (hc.fecha_registro)::date, hc.costo_nuevo, 0::numeric
    from historial_costos hc
    where (hc.origen_cambio)::text ~~ 'LISTA %'::text
      and not exists (select 1 from historial_costos_producto h2 where h2.id_producto = hc.id_producto and (h2.tipo_fuente)::text = 'lista'::text)
    order by hc.id_producto, hc.id_historial desc)
), ultimo as (
  select distinct on (docs.id_producto) docs.id_producto, docs.fuente, docs.documento, docs.proveedor, docs.fecha, docs.costo, docs.descuento_pct
  from docs
  order by docs.id_producto, docs.fecha desc, docs.fuente
)
select u.id_producto, u.fuente, u.documento, u.proveedor, u.fecha, round(u.costo, 2) as costo,
       pr.costo_unitario as costo_actual,
       round((((u.costo / pr.costo_unitario) - (1)::numeric) * (100)::numeric), 1) as variacion_pct,
       u.descuento_pct
from (ultimo u join precios pr using (id_producto))
where pr.costo_unitario > 0::numeric and u.costo > 0::numeric and u.costo < (pr.costo_unitario * 0.999)
  and not exists (select 1 from costos_baja_decision d
                  where d.id_producto = u.id_producto and d.fecha_fuente = u.fecha and d.costo_fuente = round(u.costo, 2));

create or replace view public.v_costos_subieron with (security_invoker = true) as
with docs as (
  select id_producto, 'comprobante'::text as fuente, numero_comprobante::text as documento, proveedor::text as proveedor,
         fecha_comprobante as fecha, costo_comprobante as costo, descuento_pct
  from v_costos_comprobante
  union all
  ( select distinct on (h.id_producto) h.id_producto, 'lista'::text, (h.numero_documento)::text, (pv.razon_social)::text,
           h.fecha_documento, h.precio_unitario, h.descuento_pct
    from historial_costos_producto h join proveedores pv using (id_proveedor)
    where (h.tipo_fuente)::text = 'lista'::text
    order by h.id_producto, h.fecha_documento desc, h.id_historial desc)
), ultimo as (
  select distinct on (docs.id_producto) docs.id_producto, docs.fuente, docs.documento, docs.proveedor, docs.fecha, docs.costo, docs.descuento_pct
  from docs
  order by docs.id_producto, docs.fecha desc, docs.fuente
)
select u.id_producto, u.fuente, u.documento, u.proveedor, u.fecha, round(u.costo, 2) as costo,
       pr.costo_unitario as costo_actual,
       round((((u.costo / pr.costo_unitario) - (1)::numeric) * (100)::numeric), 1) as variacion_pct,
       u.descuento_pct
from (ultimo u join precios pr using (id_producto))
where pr.costo_unitario > 0::numeric and u.costo > (pr.costo_unitario * 1.001)
  and not exists (select 1 from costos_baja_decision d
                  where d.id_producto = u.id_producto and d.fecha_fuente = u.fecha and d.costo_fuente = round(u.costo, 2));
