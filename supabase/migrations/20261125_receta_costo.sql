-- Recetas de costo: un producto puede depender del costo base de OTRO producto, por un porcentaje O por una cantidad.
--   Lavandina x1  = 75 % del costo base del Cloro x1      (receta_pct = 75)
--   Lavavajillas  = 60 % del costo base del Detergente x1 (receta_pct = 60)
--   Ciper R2      = 0,025 del costo base de la Cipermetrina x1 (receta_cantidad = 0.025)
-- Una sola definición en todo el sistema: productos.costo_base = costo limpio (sin descuento, IVA ni percepciones) y
-- precios.costo_unitario = Total Y. Al cambiar el costo base del producto base, lib/recalcular-costo.ts recalcula al dependiente.
-- A FUTURO: esta migración solo agrega columnas vacías; no modifica filas existentes ni hace backfills.

alter table public.productos
  add column if not exists receta_id_producto integer references public.productos(id_producto),
  add column if not exists receta_pct numeric(7,3),
  add column if not exists receta_cantidad numeric(12,5);

alter table public.productos drop constraint if exists productos_receta_chk;
alter table public.productos add constraint productos_receta_chk check (
  (receta_id_producto is null and receta_pct is null and receta_cantidad is null)
  or (receta_id_producto is not null and receta_id_producto <> id_producto
      and ((receta_pct is not null and receta_pct > 0 and receta_cantidad is null)
        or (receta_cantidad is not null and receta_cantidad > 0 and receta_pct is null)))
);

create index if not exists productos_receta_idx on public.productos (receta_id_producto) where receta_id_producto is not null;

comment on column public.productos.receta_id_producto is 'Producto base del que sale el costo base de este producto (receta).';
comment on column public.productos.receta_pct is 'Porcentaje del costo base del producto base (75 = 75 %). Excluyente con receta_cantidad.';
comment on column public.productos.receta_cantidad is 'Cantidad multiplicada por el costo base del producto base. Excluyente con receta_pct.';
