-- 20261119_drop_resolver_overload.sql
-- La migración del efecto Costo creó resolver_comprobante con 6 parámetros, pero quedó
-- la versión vieja de 5. PostgREST no sabe cuál elegir y da:
-- "Could not choose the best candidate function between ...".
-- Se elimina SOLO la sobrecarga vieja de 5: las llamadas con 5 argumentos siguen
-- funcionando porque el parámetro p_costo de la nueva tiene default NULL.

-- Ejecutar en el SQL Editor de Supabase (dtup-petshop).

DROP FUNCTION IF EXISTS public.resolver_comprobante(integer, text, text, boolean, boolean);
