-- Entrenamiento del asistente con imágenes: bucket privado (solo administrador) y columna de imagen.

insert into storage.buckets (id, name, public) values ('asistente-entrenamiento', 'asistente-entrenamiento', false) on conflict (id) do nothing;

create policy "asist_entr_sel" on storage.objects for select to authenticated
  using (bucket_id = 'asistente-entrenamiento' and public.es_admin());
create policy "asist_entr_ins" on storage.objects for insert to authenticated
  with check (bucket_id = 'asistente-entrenamiento' and public.es_admin());
create policy "asist_entr_upd" on storage.objects for update to authenticated
  using (bucket_id = 'asistente-entrenamiento' and public.es_admin());
create policy "asist_entr_del" on storage.objects for delete to authenticated
  using (bucket_id = 'asistente-entrenamiento' and public.es_admin());

alter table public.asistente_comandos add column if not exists imagen_path text;
alter table public.asistente_instrucciones add column if not exists imagen_path text;
