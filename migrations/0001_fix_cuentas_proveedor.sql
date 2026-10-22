-- Migración: Corregir estructura de cuentas proveedores

-- 1. Agregar columna es_credito a movimientos_cuenta_proveedor
ALTER TABLE movimientos_cuenta_proveedor
ADD COLUMN IF NOT EXISTS es_credito BOOLEAN DEFAULT false;

-- 2. Agregar constraint UNIQUE a CUIT en proveedores
ALTER TABLE proveedores
ADD CONSTRAINT unique_cuit UNIQUE(cuit) ON CONFLICT DO NOTHING;

-- 3. Marcar pagos existentes como crédito (si el tipo contiene PAGO)
UPDATE movimientos_cuenta_proveedor
SET es_credito = true
WHERE tipo IN ('PAGO', 'AJUSTE', 'DESCUENTO')
AND es_credito = false;

-- 4. Crear índice para búsquedas rápidas
CREATE INDEX IF NOT EXISTS idx_movimientos_credito
ON movimientos_cuenta_proveedor(id_proveedor, es_credito);
