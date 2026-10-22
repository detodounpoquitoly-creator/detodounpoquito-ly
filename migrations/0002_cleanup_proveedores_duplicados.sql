-- Migración: Limpiar proveedores y movimientos duplicados

-- 1. Eliminar duplicados en movimientos_cuenta_proveedor
-- Mantener solo el registro más antiguo (id más bajo) por grupo
DELETE FROM movimientos_cuenta_proveedor
WHERE id_movimiento_cc NOT IN (
  SELECT MIN(id_movimiento_cc)
  FROM movimientos_cuenta_proveedor
  GROUP BY id_proveedor, fecha_operacion, tipo, importe
);

-- 2. Borrar proveedores duplicados vacíos
DELETE FROM proveedores
WHERE razon_social IN ('LA RED COMERCIAL', 'Old Prince', 'VITALCROPS', 'Zamparo');

-- 3. Renombrar RCULIMP a INDULIMP
UPDATE proveedores
SET razon_social = 'INDULIMP HNOS S.R.L.'
WHERE razon_social = 'RCULIMP HNOS SRL';
