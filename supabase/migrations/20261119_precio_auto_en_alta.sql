-- 20261119_precio_auto_en_alta.sql
-- Ly: los productos que no tenían fila en `precios` recibieron costo por comprobante
-- pero quedaron SIN PRECIO en la tienda: el trigger trg_precio_venta_auto solo corría
-- en UPDATE, y aplicar_costos_comprobantes hace INSERT cuando el producto no tenía costo.
-- Se extension a INSERT y se recalculan los precios de los que hoy están en 0.

-- Ejecutar en el SQL Editor de Supabase (dtup-petshop).

DROP TRIGGER IF EXISTS trg_precio_venta_auto ON public.precios;
CREATE TRIGGER trg_precio_venta_auto
BEFORE INSERT OR UPDATE OF costo_unitario ON public.precios
FOR EACH ROW
WHEN (TG_OP = 'INSERT' OR OLD.costo_unitario IS DISTINCT FROM NEW.costo_unitario)
EXECUTE FUNCTION public.recalcular_precio_venta();

-- Una sola vez: tocar el costo de los productos con costo > 0 y precio público vacío/0
-- dispara el trigger y les calcula el precio (no cambia el costo).
UPDATE public.precios
   SET costo_unitario = costo_unitario
 WHERE costo_unitario > 0
   AND (precio_publico IS NULL OR precio_publico <= 0);
