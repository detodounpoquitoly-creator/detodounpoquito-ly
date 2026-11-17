-- Sección editable por producto: controla dónde aparece en la vista del cliente (tienda).
-- Si está vacía, la tienda sigue usando la sección automática (lib/secciones-tienda.ts).
alter table public.productos
  add column if not exists seccion text;
