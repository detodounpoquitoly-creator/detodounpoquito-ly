-- 20261119_v_costos_comparar_base.sql
-- Ly: el Total Y (con IVA/percepciones) se guarda en precios.costo_unitario, pero
-- Costos desde comprobantes debe comparar el renglón del comprobante (costo SIN impuestos)
-- contra la BASE X guardada en productos.costo_base. Si no, marca diferencias falsas.
-- Misma vista, mismo nombre: solo cambia el campo costo_actual.

create or replace view public.v_costos_comprobante as
select distinct on (i.id_producto)
    i.id_producto,
    p.nombre,
    pv.razon_social as proveedor,
    c.numero_comprobante,
    c.fecha_comprobante,
    c.id_comprobante,
    i.id_item,
    round(i.importe_total / nullif(i.cantidad, 0) / i.factor_unidad, 2) as costo_comprobante,
    coalesce(p.costo_base, pr.costo_unitario, 0) as costo_actual
from items_compra i
  join comprobantes_compra c using (id_comprobante)
  join proveedores pv on pv.id_proveedor = c.id_proveedor
  join productos p on p.id_producto = i.id_producto
  left join precios pr on pr.id_producto = i.id_producto
where c.estado = 'APROBADO' and i.id_producto is not null
  and i.cantidad > 0 and i.importe_total > 0
  and c.tipo_comprobante !~* 'NOTA_%'
order by i.id_producto, c.fecha_comprobante desc, i.id_item desc;
