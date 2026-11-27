-- Objetos que existen en producción pero no tienen definición en el repo (inferidos del código). SON STUBS.
create table if not exists public.tipos_comprobante (
  id_tipo serial primary key, nombre text not null unique, movimiento text,
  activo boolean not null default true, es_custom boolean not null default false);
create table if not exists public.avisos (id serial primary key, id_comprobante integer, mensaje text);
alter table public.comprobantes_compra
  add column if not exists retenciones numeric(14,2) not null default 0,
  add column if not exists confirmacion_costos jsonb;
alter table public.proveedores add column if not exists afecta_stock boolean not null default true;
