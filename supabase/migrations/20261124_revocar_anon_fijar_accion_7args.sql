-- fijar_accion_proveedor_tipo (7 parámetros, la que usa /api/revision/accion) estaba ejecutable por PUBLIC y anon
-- (SECURITY DEFINER, escribe regla_impacto_proveedor). Se alinea con 20261112_seguridad_revocar_anon.sql.
-- La sobrecarga de 6 parámetros NO se elimina: el Apps Script puede llamarla (ver 20261119_proveedor_columnas_y_costo.sql);
-- ya estaba cerrada a PUBLIC/anon.
revoke execute on function public.fijar_accion_proveedor_tipo(integer, text, text, text, text, text, text) from public, anon;
grant execute on function public.fijar_accion_proveedor_tipo(integer, text, text, text, text, text, text) to authenticated, service_role;
