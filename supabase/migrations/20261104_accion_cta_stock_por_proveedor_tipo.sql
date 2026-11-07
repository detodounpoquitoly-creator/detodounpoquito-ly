-- APLICADA en dtup-petshop (verificado: columnas accion_cta_cte / accion_stock existen).
-- Acción de cuenta corriente y de stock por proveedor + tipo, con los mismos valores del desplegable:
--   suma | resta | sin_accion. El signo sale de esta acción, no del campo movimiento del tipo.
-- Sin valor (NULL) = sin regla: el comprobante va a Revisión.
-- No se hace backfill desde afecta_cta_cte / afecta_stock: esos booleanos no distinguen suma de resta.

ALTER TABLE public.regla_impacto_proveedor
  ADD COLUMN IF NOT EXISTS accion_cta_cte text
    CHECK (accion_cta_cte IN ('suma','resta','sin_accion')),
  ADD COLUMN IF NOT EXISTS accion_stock text
    CHECK (accion_stock IN ('suma','resta','sin_accion'));

-- PENDIENTE, NO INCLUIDO (esta migración por sí sola no cambia ningún comportamiento):
-- 1) clasificar_documento: exigir accion_cta_cte y accion_stock no nulos; si faltan -> REVISION.
-- 2) corregir_impacto_comprobante: el signo de cuenta corriente sale de accion_cta_cte
--    (suma = +1, resta = -1, sin_accion = no imputa). Hace falta guardar el signo aplicado
--    en cada comprobante, para que la reversa use el mismo signo que la aplicación original.
-- 3) Comprobantes ya cargados: no se reescriben.
