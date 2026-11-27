-- Andamiaje SÓLO para un Postgres local descartable. NUNCA correr en Supabase.
do $$ begin
  if current_setting('cluster_name') <> 'zz_prueba' then
    raise exception 'ABORTADO: esta base no es el cluster de prueba (cluster_name <> zz_prueba)';
  end if;
end $$;
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb);
-- auth.uid() controlable: select set_config('zz.uid', '<uuid>', false)
create function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('zz.uid', true), '')::uuid $$;
create schema extensions;
grant usage on schema auth, public, extensions to anon, authenticated, service_role;
-- Imita los privilegios por defecto de Supabase (sin esto los "revoke" no probarían nada).
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
set check_function_bodies = off;
