-- 20261119_costo_base_e_iva.sql
-- Ly: un solo cálculo de costos. X = base SIN descuento/IVA/percepciones.
-- Se guarda X aparte para poder recalcular sin inflar el costo, y el IVA % es editable (default 21).

alter table public.productos add column if not exists costo_base numeric;
alter table public.productos add column if not exists iva_pct numeric default 21;

-- Inicializar X con el costo actual para los productos que todavía no lo tienen.
update public.productos
   set costo_base = precio_unitario_base.costo_unitario
  from (select id_producto, costo_unitario from public.precios) as precio_unitario_base
 where public.productos.id_producto = precio_unitario_base.id_producto
   and public.productos.costo_base is null;
