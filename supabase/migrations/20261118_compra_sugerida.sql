-- Compra sugerida: promedio diario de ingresos por producto x cobertura configurable.
-- total = historial importado + lo que el sistema registro despues del corte del import.
-- sugerido = techo(promedio_diario * cobertura + minimo - stock), nunca negativo.

insert into public.configuracion (clave, valor)
select 'cobertura_compra_dias', '30'
where not exists (select 1 from public.configuracion where clave = 'cobertura_compra_dias');

create or replace view public.v_compra_sugerida
with (security_invoker = true) as
with dias as (
  select greatest((current_date - date '2024-11-01'), 1)::numeric as n
),
sistema as (
  select i.id_producto,
         sum(i.cantidad * coalesce(i.factor_unidad, 1)) as cantidad
    from items_compra i
    join comprobantes_compra c using (id_comprobante)
   where c.estado = 'APROBADO'
     and c.tipo_comprobante not ilike 'NOTA_%'
     and i.estado_coincidencia not in ('DESCARTADO', 'IGNORAR')
     and i.id_producto is not null
   group by i.id_producto
),
totales as (
  select p.id_producto,
         p.stock_actual,
         p.stock_minimo,
         p.es_insumo,
         coalesce(p.ingresos_base, 0)
           + coalesce((select sum(i.cantidad * coalesce(i.factor_unidad, 1))
                         from items_compra i
                         join comprobantes_compra c using (id_comprobante)
                        where i.id_producto = p.id_producto
                          and c.estado = 'APROBADO'
                          and c.tipo_comprobante not ilike 'NOTA_%'
                          and c.fecha_comprobante > coalesce(p.ingresos_base_hasta, date '2024-11-01')
                          and i.estado_coincidencia not in ('DESCARTADO', 'IGNORAR')), 0) as total
    from productos p
)
select t.id_producto,
       t.stock_actual,
       t.stock_minimo,
       t.es_insumo,
       t.total,
       round(t.total / d.n, 4) as promedio_diario,
       greatest(
         ceil(round(t.total / d.n, 4)
              * coalesce((select valor::numeric from configuracion where clave = 'cobertura_compra_dias'), 30)
              + t.stock_minimo - t.stock_actual),
         0) as sugerido
  from totales t
  cross join dias d
 where not t.es_insumo;

grant select on public.v_compra_sugerida to authenticated;
