-- El trigger de alta de usuarios insertaba en perfiles con RLS activo y sin política de insert
-- para el rol de auth: "Database error creating new user". Como SECURITY DEFINER corre con el
-- dueño de la función y puede insertar el perfil. (Aplicado en dtup-petshop.)
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.perfiles (id, nombre, email, rol)
  values (new.id, new.raw_user_meta_data->>'nombre', new.email, 'cliente');
  return new;
end;
$$;
