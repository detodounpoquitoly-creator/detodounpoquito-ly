-- Descuento aplicado a un producto (porcentaje). Solo agrega la columna con default 0; no cambia datos existentes.
alter table public.productos add column if not exists descuento_pct numeric(5,2) not null default 0;
