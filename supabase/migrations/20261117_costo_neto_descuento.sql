-- Fase 3a (corrección): el costo del comprobante sale del precio NElTO de descuento.
-- Motivo: hay comprobantes donde el importe del renglón viene bruto (el descuento está en la columna dto
-- pero no restado del importe, porque el papel cobra bruto). El costo del producto debe ser neto igual.
-- Antes: importe_total / cantidad. Ahora: precio_unitario * (1 - descuento_pct/100).
-- La estructura y el orden de columnas se mantienen (v_costos_bajaron y v_costos_subieron dependen de ellas).

create or replace view public.v_costos_comprobante as
 SELECT DISTINCT ON (i.id_producto) i.id_producto,
    p.nombre,
    pv.razon_social AS proveedor,
    c.numero_comprobante,
    c.fecha_comprobante,
    c.id_comprobante,
    i.id_item,
    round(i.precio_unitario * (1 - coalesce(i.descuento_pct, 0::numeric) / 100::numeric) / NULLIF(i.factor_unidad, 0::numeric), 2) AS costo_comprobante,
    COALESCE(pr.costo_unitario, 0::numeric) AS costo_actual,
    i.descuento_pct
   FROM items_compra i
     JOIN comprobantes_compra c USING (id_comprobante)
     JOIN proveedores pv ON pv.id_proveedor = c.id_proveedor
     JOIN productos p ON p.id_producto = i.id_producto
     LEFT JOIN precios pr ON pr.id_producto = i.id_producto
  WHERE c.estado::text = 'APROBADO'::text
    AND i.id_producto IS NOT NULL
    AND i.cantidad > 0::numeric
    AND i.precio_unitario > 0::numeric
    AND c.tipo_comprobante::text !~~* 'NOTA_%'::text
    AND (i.precio_unitario * (1 - coalesce(i.descuento_pct, 0::numeric) / 100::numeric)) >= 5::numeric
  ORDER BY i.id_producto, c.fecha_comprobante DESC, i.id_item DESC;
