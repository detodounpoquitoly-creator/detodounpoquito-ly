-- expirar_pedidos_pendientes es SECURITY DEFINER y no valida rol: por defecto Postgres da EXECUTE a PUBLIC,
-- así que cualquiera (incluso sin sesión) podía llamarla por RPC. La ejecuta solo el cron (/api/pedidos/expirar, service_role).
revoke execute on function public.expirar_pedidos_pendientes(integer) from public, anon, authenticated;
grant execute on function public.expirar_pedidos_pendientes(integer) to service_role;
