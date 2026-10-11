-- Ofertas como banner (hasta 2 activas a la vez, controlado desde el panel) y suscripciones push.
-- Aplicada en dtup-petshop el 2026-10-11.
alter table public.ofertas add column if not exists banner boolean not null default false;

create table if not exists public.push_suscripciones (
  endpoint text primary key,
  p256dh text not null,
  auth text not null,
  creado_en timestamptz not null default now()
);

-- Sin políticas: solo el servidor (clave de servicio) puede leer o escribir.
alter table public.push_suscripciones enable row level security;
