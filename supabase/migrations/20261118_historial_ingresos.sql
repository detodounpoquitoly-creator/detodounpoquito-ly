-- Historial de ingresos por producto (la planilla que Ly venia manteniendo).
-- Se guarda el TOTAL acumulado hasta una fecha de corte, no cada movimiento:
-- total = ingresos_base + lo que el sistema registro despues de ingresos_base_hasta.
alter table public.productos
  add column if not exists ingresos_base numeric(12,2) not null default 0,
  add column if not exists ingresos_base_hasta date,
  add column if not exists vencimiento date,
  add column if not exists stock_referencia numeric(12,2);

create index if not exists idx_productos_vencimiento on public.productos (vencimiento) where vencimiento is not null;
