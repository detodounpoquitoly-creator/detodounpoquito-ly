-- 20261119_v_costos_comparar_base.sql
-- Ly: el Total Y (con IVA/percepciones) se guarda en precios.costo_unitario, pero
-- Costos desde comprobantes debe comparar el renglón del comprobante (costo SIN impuestos)
-- contra la BASE X guardada en productos.costo_base. Si no, marca diferencias falsas.
-- Misma vista, MISMAS columnas y filtros que en producción (incluye descuento_pct y el >= 5).
-- Solo cambia costo_actual: de pr.costo_unitario a coalesce(p.costo_base, pr.costo_unitario, 0).

create or replace view public.v_costos_comprobante as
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
    i.descuento_pct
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
