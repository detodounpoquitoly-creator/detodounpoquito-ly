-- 20261124_v_costos_comprobante_bruto_limpio.sql
-- Refleja FIELMENTE la definición viva de v_costos_comprobante en dtup-petshop (13 columnas, sin reloptions).
-- Costo base = limpio (sin descuento, IVA ni percepciones). Sin despejes automáticos de IVA.
--   costo_comprobante         = neto del renglón (importe_total, ya con descuento) por unidad de stock.
--   costo_comprobante_bruto   = precio_unitario por unidad de stock (sin descuento); divisor protegido contra cero.
--   costo_base / costo_actual = productos.costo_base (X), con respaldo precios.costo_unitario.
--   costo_actual_efectivo     = costo_base × (1 − descuento_pct del producto).
-- Ya aplicada en la base viva; este archivo solo la documenta. Es idempotente (create or replace con las mismas columnas).

create or replace view public.v_costos_comprobante as
SELECT DISTINCT ON (i.id_producto) i.id_producto,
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
    round(i.precio_unitario / COALESCE(NULLIF(i.factor_unidad, 0::numeric), 1::numeric), 2) AS costo_comprobante_bruto,
    round(COALESCE(p.costo_base, pr.costo_unitario, 0::numeric) * (1::numeric - COALESCE(p.descuento_pct, 0::numeric) / 100::numeric), 2) AS costo_actual_efectivo
   FROM items_compra i
     JOIN comprobantes_compra c USING (id_comprobante)
     JOIN proveedores pv ON pv.id_proveedor = c.id_proveedor
     JOIN productos p ON p.id_producto = i.id_producto
     LEFT JOIN precios pr ON pr.id_producto = i.id_producto
  WHERE c.estado::text = 'APROBADO'::text AND i.id_producto IS NOT NULL AND i.cantidad > 0::numeric AND i.importe_total > 0::numeric AND c.tipo_comprobante::text !~~* 'NOTA_%'::text AND (i.importe_total / i.cantidad) >= 5::numeric
  ORDER BY i.id_producto, c.fecha_comprobante DESC, i.id_item DESC;
