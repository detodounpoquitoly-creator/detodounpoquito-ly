-- Configuración de la tienda (portada, redes). Lectura pública; escritura solo administrador.
-- Aplicada en dtup-petshop el 2026-10-11.
create table if not exists public.configuracion (
  clave text primary key,
  valor text,
  actualizado_en timestamptz not null default now()
);
alter table public.configuracion enable row level security;
create policy "configuracion lectura publica" on public.configuracion for select using (true);
create policy "configuracion admin escribe" on public.configuracion for all to authenticated
  using (exists (select 1 from public.perfiles p where p.id = auth.uid() and p.rol = 'administrador'))
  with check (exists (select 1 from public.perfiles p where p.id = auth.uid() and p.rol = 'administrador'));
insert into public.configuracion (clave, valor) values ('imagen_portada', ''), ('instagram', ''), ('facebook', '')
on conflict (clave) do nothing;
insert into storage.buckets (id, name, public) values ('portada', 'portada', true) on conflict (id) do nothing;
create policy "portada lectura publica" on storage.objects for select using (bucket_id = 'portada');
create policy "portada admin sube" on storage.objects for insert to authenticated
  with check (bucket_id = 'portada' and exists (select 1 from public.perfiles p where p.id = auth.uid() and p.rol = 'administrador'));
create policy "portada admin reemplaza" on storage.objects for update to authenticated
  using (bucket_id = 'portada' and exists (select 1 from public.perfiles p where p.id = auth.uid() and p.rol = 'administrador'))
  with check (bucket_id = 'portada' and exists (select 1 from public.perfiles p where p.id = auth.uid() and p.rol = 'administrador'));
create policy "portada admin borra" on storage.objects for delete to authenticated
  using (bucket_id = 'portada' and exists (select 1 from public.perfiles p where p.id = auth.uid() and p.rol = 'administrador'));
