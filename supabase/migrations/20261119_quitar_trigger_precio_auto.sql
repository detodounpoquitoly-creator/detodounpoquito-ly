-- 20261119_quitar_trigger_precio_auto.sql
-- Ly: el cálculo único de precios (lib/calculos-costos.ts + API /recalcular) ya hace
-- el redondeo a centena con el margen. El trigger viejo trg_precio_venta_auto vuelve
-- a calcular con la regla anterior y pisa ese redondeo. Se retira para que haya UNA sola regla.
-- Los precios actuales NO se tocan.

-- Ejecutar en el SQL Editor de Supabase (dtup-petshop).

DROP TRIGGER IF EXISTS trg_precio_venta_auto ON public.precios;
