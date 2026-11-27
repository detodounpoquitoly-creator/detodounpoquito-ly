-- Proveedor del producto, elegido en el alta (components/panel/ProductoForm.tsx → /api/stock/nuevo).
-- Opcional: queda vacío para los productos existentes. No reemplaza alias_producto_proveedor (vínculo de comprobantes).
-- Correr en el SQL Editor. Hasta que se corra, el alta guarda igual y omite el proveedor (42703/PGRST204).
alter table public.productos
  add column if not exists id_proveedor integer references public.proveedores(id_proveedor);

create index if not exists productos_id_proveedor_idx on public.productos (id_proveedor);

notify pgrst, 'reload schema';
