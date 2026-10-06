-- Marca "precio de referencia (carga masiva)": precio público importado sin costo cargado.
-- Se desmarca solo al guardar el producto con un costo mayor a 0. Ya aplicada en dtup-petshop el 2026-10-06.
alter table public.productos add column if not exists precio_referencia boolean not null default false;
update public.productos p set precio_referencia = true
from public.precios pr
where pr.id_producto = p.id_producto and coalesce(pr.costo_unitario,0) <= 0 and coalesce(pr.precio_publico,0) > 0;
