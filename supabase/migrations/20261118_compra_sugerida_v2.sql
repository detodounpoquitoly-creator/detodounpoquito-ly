-- v2 de la compra sugerida: la version anterior usaba una subconsulta correlacionada por producto y,
-- con RLS y ORDER BY, superaba el statement timeout (8 s). Ahora resuelve en una sola pasada.
create or replace view public.v_compra_sugerida
with (security_invoker = true) as
with cfg as (
  select coalesce((select valor::numeric from configuracion where clave = 'cobertura_compra_dias'), 30) as cob
),
dias as (
  select greatest((current_date - date '2024-11-01'), 1)::numeric as n
),
sis as (
  select i.id_producto,
         sum(i.cantidad * coalesce(i.factor_unidad, 1)) as cant
    from items_compra i
    join comprobantes_compra c using (id_comprobante)
    join productos p on p.id_producto = i.id_producto
   where c.estado = 'APROBADO'
     and c.tipo_comprobante not ilike 'NOTA_%'
     and i.estado_coincidencia not in ('DESCARTADO', 'IGNORAR')
     and c.fecha_comprobante > coalesce(p.ingresos_base_hasta, date '2024-11-01')
   group by i.id_producto
)
select p.id_producto,
       p.stock_actual,
       p.stock_minimo,
       p.es_insumo,
       coalesce(p.ingresos_base, 0) + coalesce(sis.cant, 0) as total,
       round((coalesce(p.ingresos_base, 0) + coalesce(sis.cant, 0)) / d.n, 4) as promedio_diario,
       greatest(
         ceil(round((coalesce(p.ingresos_base, 0) + coalesce(sis.cant, 0)) / d.n, 4) * cfg.cob
              + p.stock_minimo - p.stock_actual),
         0) as sugerido
  from productos p
  left join sis on sis.id_producto = p.id_producto
  cross join dias d
  cross join cfg
 where not p.es_insumo;
