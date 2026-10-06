-- Última modificación de productos: quién hizo el cambio (la fecha ya existe en fecha_actualizacion).
-- Ya aplicada en el proyecto dtup-petshop el 2026-10-06.
alter table public.productos add column if not exists usuario_actualizacion varchar(150);
