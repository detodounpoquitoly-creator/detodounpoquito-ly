-- Efectos por proveedor y tipo (dictado de Ly, memoria efectos-por-proveedor). Cuenta / Stock / Costo.
-- Solo completa reglas SIN definir (accion_cta_cte nula): no pisa las que ya tienen un efecto cargado.
insert into public.tipos_comprobante (nombre, movimiento, activo, es_custom)
select 'COMPROBANTE_X', 'debe', true, false
where not exists (select 1 from public.tipos_comprobante where nombre = 'COMPROBANTE_X');

with todos as (select unnest(array[7,9,10,32,29,41,19,48,49,22,15,45,26,14]) id),
reglas(id_proveedor, tipo, cta, sto, cto) as (
  -- CTA ST CTO en todo comprobante; la nota de crédito siempre resta en cuenta (stock y costo no se tocan).
  select id, t, 'suma','suma','suma' from todos, unnest(array['FACTURA_A','FACTURA_X','COMPROBANTE_X','REMITO']) t
  union all select id, 'NOTA_CREDITO_A','resta','sin_accion','sin_accion' from todos
  -- AyB: solo cuenta
  union all select 6, t, 'suma','sin_accion','sin_accion' from unnest(array['FACTURA_A','FACTURA_X','COMPROBANTE_X']) t
  union all select 6, 'NOTA_CREDITO_A','resta','sin_accion','sin_accion'
  -- Esperanza: todo; nota de crédito = cuenta
  union all select 28, t, 'suma','suma','suma' from unnest(array['FACTURA_A','FACTURA_X','COMPROBANTE_X','REMITO']) t
  union all select 28, 'NOTA_CREDITO_A','resta','sin_accion','sin_accion'
  -- Plásticos Sudamericanos: solo stock y costo
  union all select 37, t, 'sin_accion','suma','suma' from unnest(array['FACTURA_A','FACTURA_X','COMPROBANTE_X']) t
  -- Tierra: ingreso de tierra, sin cuenta, con stock y costo
  union all select 24, t, 'sin_accion','suma','suma' from unnest(array['FACTURA_X','COMPROBANTE_X','REMITO']) t
  -- Salas y Vigil: facturas A sin efecto; comprobante X todo; NC A sin efecto; NC X resta todo
  union all select s, 'FACTURA_A','sin_accion','sin_accion','sin_accion' from unnest(array[60,25]) s
  union all select s, t, 'suma','suma','suma' from unnest(array[60,25]) s, unnest(array['FACTURA_X','COMPROBANTE_X']) t
  union all select s, 'NOTA_CREDITO_A','sin_accion','sin_accion','sin_accion' from unnest(array[60,25]) s
  union all select s, 'NOTA_CREDITO_X','resta','resta','resta' from unnest(array[60,25]) s
  -- Zamparo: facturas A cuenta y costo; comprobante X solo stock; NC cuenta, costo y stock negativo
  union all select 27, 'FACTURA_A','suma','sin_accion','suma'
  union all select 27, t, 'sin_accion','suma','sin_accion' from unnest(array['FACTURA_X','COMPROBANTE_X']) t
  union all select 27, 'NOTA_CREDITO_A','resta','resta','suma'
  -- Distribuidora del Sur: facturas A solo contables; comprobante X (presupuesto) todo
  union all select 12, 'FACTURA_A','sin_accion','sin_accion','sin_accion'
  union all select 12, 'COMPROBANTE_X','suma','suma','suma'
)
insert into public.regla_impacto_proveedor
  (id_proveedor, tipo_comprobante, afecta_cta_cte, afecta_stock, accion_cta_cte, accion_stock, accion_costo, actualizado_por)
select r.id_proveedor, r.tipo, r.cta <> 'sin_accion', r.sto <> 'sin_accion', r.cta, r.sto, r.cto, 'carga memoria efectos-por-proveedor'
from reglas r
join public.proveedores p on p.id_proveedor = r.id_proveedor
join public.tipos_comprobante t on t.nombre = r.tipo
on conflict (id_proveedor, tipo_comprobante) do update
  set afecta_cta_cte = excluded.afecta_cta_cte, afecta_stock = excluded.afecta_stock,
      accion_cta_cte = excluded.accion_cta_cte, accion_stock = excluded.accion_stock,
      accion_costo = excluded.accion_costo, actualizado_por = excluded.actualizado_por, actualizado_at = now()
  where public.regla_impacto_proveedor.accion_cta_cte is null;
