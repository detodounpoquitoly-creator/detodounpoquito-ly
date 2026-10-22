-- Revisión de comprobantes: nota/aclaración del administrador por comprobante
alter table public.comprobantes_compra add column if not exists nota_revision text;

-- Mapeo de ítems: acción propia para ítems que no son producto (NC, bonificación, flete, etc.)
alter table public.items_compra add column if not exists accion text;

create table if not exists public.acciones_item (
  nombre text primary key,
  creado_en timestamptz not null default now()
);

insert into public.acciones_item(nombre) values
  ('Nota de crédito'), ('Bonificación'), ('Descuento'), ('Flete'), ('Ajuste')
on conflict do nothing;

alter table public.acciones_item enable row level security;
drop policy if exists acciones_item_auth on public.acciones_item;
create policy acciones_item_auth on public.acciones_item
  for all to authenticated using (true) with check (true);
