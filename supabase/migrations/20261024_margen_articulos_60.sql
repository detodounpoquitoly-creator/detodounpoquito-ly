-- Margen sugerido de ARTICULOS (venta entera, presentación "No"): 55% → 60%.
-- Solo esta fila; el resto de margenes_categoria no cambia. No modifica precios: se usa como margen sugerido
-- (importador de listas y formulario de Productos) cuando el producto no tiene margen propio.
update public.margenes_categoria set margen = 60 where categoria = 'ARTICULOS' and presentacion = 'No';
