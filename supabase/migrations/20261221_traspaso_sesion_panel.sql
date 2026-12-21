-- Entrada directa del Panel a Cargar comprobantes (pedido de Ly, 21/12/2026).
-- El Panel y el Tablero están en dominios distintos: la sesión no se comparte sola.
-- El Panel pide un código de un solo uso (vence a los 60 segundos) y abre el Tablero con ese código;
-- el Tablero lo canjea del lado del servidor y abre la sesión de ESE usuario. Sin contraseñas ni tokens en el enlace.
-- Volver atrás: drop function public.panel_traspaso_tablero(); drop function public.consumir_traspaso_sesion(text); drop table public.traspaso_sesion;

create table if not exists public.traspaso_sesion (
  codigo    text primary key,
  user_id   uuid not null,
  creado_at timestamptz not null default now(),
  vence_at  timestamptz not null,
  usado_at  timestamptz
);
alter table public.traspaso_sesion enable row level security;
-- Sin políticas: nadie la lee ni la escribe directo; solo las dos funciones de abajo.
revoke all on public.traspaso_sesion from anon, authenticated;

-- Lo llama el Panel con la sesión del usuario. Mismos permisos que el menú: administrador o absoluta.
create or replace function public.panel_traspaso_tablero()
returns text
language plpgsql
security definer
set search_path to 'public', 'extensions', 'pg_temp'
as $$
declare
  v_uid uuid := auth.uid();
  v_codigo text;
begin
  if v_uid is null then raise exception 'sin sesión'; end if;
  if coalesce(public.panel_perfil(), '') not in ('administrador', 'absoluta') then
    raise exception 'sin acceso a Cargar comprobantes';
  end if;
  delete from traspaso_sesion where vence_at < now() - interval '1 hour';
  v_codigo := encode(gen_random_bytes(24), 'hex');
  insert into traspaso_sesion (codigo, user_id, vence_at) values (v_codigo, v_uid, now() + interval '60 seconds');
  return v_codigo;
end $$;
revoke all on function public.panel_traspaso_tablero() from public, anon;
grant execute on function public.panel_traspaso_tablero() to authenticated;

-- Lo llama el Tablero con la clave de servicio: canjea el código una sola vez y devuelve el usuario.
create or replace function public.consumir_traspaso_sesion(p_codigo text)
returns uuid
language sql
security definer
set search_path to 'public', 'pg_temp'
as $$
  update traspaso_sesion set usado_at = now()
   where codigo = p_codigo and usado_at is null and vence_at > now()
  returning user_id;
$$;
revoke all on function public.consumir_traspaso_sesion(text) from public, anon, authenticated;
grant execute on function public.consumir_traspaso_sesion(text) to service_role;
