-- RLS en los historiales que quedaron afuera de la fase 3: sin RLS, anon y authenticated podían leer,
-- insertar, modificar y borrar filas con la clave pública.
-- Misma regla que historial_costos (web_admin_all, permiso productos.costos; el administrador lo tiene siempre).
-- La clave de servicio no pasa por RLS: aplicar-aumento, precios/historial y la Edge Function procesar-comprobante
-- siguen igual. Con sesión: /panel/costos (administrador) y el importador de listas (administrador).

alter table public.historial_precios enable row level security;
drop policy if exists web_admin_all on public.historial_precios;
create policy web_admin_all on public.historial_precios
  for all to authenticated
  using (public.tiene_permiso('productos.costos'))
  with check (public.tiene_permiso('productos.costos'));

alter table public.historial_costos_producto enable row level security;
drop policy if exists web_admin_all on public.historial_costos_producto;
create policy web_admin_all on public.historial_costos_producto
  for all to authenticated
  using (public.tiene_permiso('productos.costos'))
  with check (public.tiene_permiso('productos.costos'));
