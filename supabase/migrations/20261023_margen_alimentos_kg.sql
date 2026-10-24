-- Margen sugerido para ALIMENTOS fraccionados por "kg" (Cat Chow, Dog Chow, cereales de Zamparo…): no había fila
-- para esa presentación y el importador de listas y el formulario de Productos no podían calcular el precio.
-- 55% = mismo valor que ALIMENTOS "x1". Solo se usa cuando el producto no tiene margen propio en precios.
insert into public.margenes_categoria (categoria, presentacion, margen)
values ('ALIMENTOS', 'kg', 55)
on conflict (categoria, presentacion) do update set margen = excluded.margen;
