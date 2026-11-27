-- El vendedor ve $0 en Producto venta, Nueva venta, Ofertas, Etiquetas y el chat del Asistente.
-- Causa: el 12/11 panel_productos pasó a security_invoker (auditorias/2026-11-12-vistas-security-invoker-resto.md)
-- y hereda la RLS de precios, que solo deja leer al administrador o a quien tiene productos.costos.
-- Arreglo: la vista vuelve a leer con los permisos de su dueño. Sigue filtrando con es_staff()
-- (vendedor o administrador) y NO expone costos: solo precio público, reventa y oferta.
-- No modifica datos. Aplicar en el SQL editor de Supabase (proyecto dtup-petshop).
alter view public.panel_productos set (security_invoker = false);

-- Control (debe dar false):
-- select coalesce((select option_value::boolean from pg_options_to_table(c.reloptions) where option_name = 'security_invoker'), false)
--   from pg_class c where c.oid = 'public.panel_productos'::regclass;
