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

-- Esta migración SÍ crea las columnas de acción (ALTER TABLE de arriba) y de ella depende toda la 20261105.
-- Los "pasos 1 y 2" del handoff (clasificar_documento exige acciones no nulas; corregir_impacto_comprobante
-- toma el signo de accion_cta_cte y lo guarda en signo_cta_cte) viven en la 20261105, no aquí.
-- Comprobantes ya cargados: no se reescriben en esta migración; el backfill de signo_cta_cte es una migración aparte.
