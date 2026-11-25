-- La tienda no muestra productos sin precio público, aunque estén tildados como visibles.
-- Antes la regla solo se aplicaba al guardar (formulario y publicado masivo); un producto que quedaba sin precio seguía publicado.
-- Misma vista, mismas columnas y mismo security_invoker; solo se agrega la condición de precio público > 0.
-- A FUTURO: no modifica filas; solo cambia qué devuelve la vista.
create or replace view public.catalogo_web with (security_invoker = true) as
 select p.id_producto,
    p.nombre,
    p.marca,
    p.descripcion,
    p.imagen_url,
    p.categoria,
    p.es_fraccion,
    p.tipo_fraccion,
    pr.precio_publico,
    true as disponible,
    ( select o.precio_oferta
           from ofertas o
          where o.id_producto = p.id_producto and o.activa and o.desde <= now() and (o.hasta is null or o.hasta > now())
          order by o.desde desc
         limit 1) as precio_oferta,
    p.id_producto_padre,
    p.cantidad_fraccion
   from productos p
     left join precios pr on pr.id_producto = p.id_producto
  where p.estado::text = 'ACTIVO'::text and p.visible_web and coalesce(pr.precio_publico, 0) > 0;
