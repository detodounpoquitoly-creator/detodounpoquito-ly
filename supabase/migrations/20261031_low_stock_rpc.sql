CREATE OR REPLACE FUNCTION public.get_low_stock_products()
 RETURNS TABLE(id_producto integer, nombre character varying, stock_actual numeric, stock_minimo numeric)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  RETURN QUERY
  SELECT p.id_producto, p.nombre, p.stock_actual, p.stock_minimo
  FROM public.productos p
  WHERE p.stock_actual <= p.stock_minimo
    AND p.estado = 'ACTIVO'
  ORDER BY p.stock_actual ASC;
END;
$function$;
