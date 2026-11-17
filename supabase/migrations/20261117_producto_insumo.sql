-- Marca de insumo: productos que no se venden (botellas y tapas). Se usan para envasar otros productos
-- y no deben aparecer en la tienda, en las alertas de stock bajo ni en la lista de compra.
alter table public.productos
  add column if not exists es_insumo boolean not null default false;

create index if not exists idx_productos_insumo on public.productos (es_insumo) where es_insumo;
