-- Sub-permisos de Productos (en perfiles.permisos, junto a las secciones):
-- productos.datos | productos.imagen | productos.stock | productos.publicar | productos.precios | productos.costos
-- Ejecutar en el SQL Editor de Supabase (proyecto dtup-petshop) ANTES de desplegar el código.

-- 0) La restricción de perfiles solo aceptaba secciones: se amplía con los sub-permisos de Productos.
alter table public.perfiles drop constraint if exists perfiles_permisos_validos;
alter table public.perfiles add constraint perfiles_permisos_validos check (permisos <@ array[
  'stock','ventas','pedidos','productos','ofertas','ingreso','compras','proveedores','propuestas',
  'productos.datos','productos.imagen','productos.stock','productos.publicar','productos.precios','productos.costos'
]::text[]);

-- 1) Vendedores que ya tenían Productos conservan lo que podían hacer.
update public.perfiles
set permisos = (select array_agg(distinct x) from unnest(permisos || array['productos.datos','productos.imagen','productos.stock','productos.publicar','productos.precios','productos.costos']) x)
where rol = 'vendedor' and 'productos' = any(permisos);

-- 2) precios e historial_costos: acceso directo solo con permiso de costos.
drop policy if exists web_admin_all on public.precios;
create policy web_admin_all on public.precios for all to authenticated
  using (public.tiene_permiso('productos.costos')) with check (public.tiene_permiso('productos.costos'));
drop policy if exists web_admin_all on public.historial_costos;
create policy web_admin_all on public.historial_costos for all to authenticated
  using (public.tiene_permiso('productos.costos')) with check (public.tiene_permiso('productos.costos'));

-- 3) Guardia por campo en productos.
create or replace function public.guardia_campos_productos() returns trigger
language plpgsql set search_path to 'public' as $$
begin
  if auth.uid() is null or public.es_admin() then return new; end if;
  if tg_op = 'INSERT' then
    if not public.tiene_permiso('productos.datos') then raise exception 'Sin permiso para crear productos'; end if;
    if new.imagen_url is not null and not public.tiene_permiso('productos.imagen') then raise exception 'Sin permiso para editar la imagen'; end if;
    if new.visible_web and not public.tiene_permiso('productos.publicar') then raise exception 'Sin permiso para publicar productos'; end if;
    return new;
  end if;
  if (new.codigo_interno, new.nombre, new.categoria, new.marca, new.descripcion, new.tiene_iva, new.es_fraccion, new.tipo_fraccion)
     is distinct from (old.codigo_interno, old.nombre, old.categoria, old.marca, old.descripcion, old.tiene_iva, old.es_fraccion, old.tipo_fraccion)
     and not public.tiene_permiso('productos.datos') then
    raise exception 'Sin permiso para editar nombre, código, categoría, marca, descripción, IVA o fraccionado';
  end if;
  if new.imagen_url is distinct from old.imagen_url and not public.tiene_permiso('productos.imagen') then
    raise exception 'Sin permiso para editar la imagen';
  end if;
  if new.stock_minimo is distinct from old.stock_minimo and not public.tiene_permiso('productos.stock') then
    raise exception 'Sin permiso para editar el stock mínimo';
  end if;
  if (new.visible_web, new.estado) is distinct from (old.visible_web, old.estado) and not public.tiene_permiso('productos.publicar') then
    raise exception 'Sin permiso para publicar, ocultar o activar productos';
  end if;
  return new;
end $$;
drop trigger if exists trg_guardia_campos on public.productos;
create trigger trg_guardia_campos before insert or update on public.productos
  for each row execute function public.guardia_campos_productos();

-- 4) Guardia en precios: costo/margen exigen "costos"; precio público/reventa exigen "precios".
create or replace function public.guardia_campos_precios() returns trigger
language plpgsql set search_path to 'public' as $$
declare cm boolean; pr boolean;
begin
  if auth.uid() is null or public.es_admin() then return new; end if;
  if tg_op = 'INSERT' then
    cm := new.costo_unitario <> 0 or new.margen_publico <> 0 or new.margen_reventa <> 0;
    pr := new.precio_publico <> 0 or new.precio_reventa <> 0;
  else
    cm := (new.costo_unitario, new.margen_publico, new.margen_reventa) is distinct from (old.costo_unitario, old.margen_publico, old.margen_reventa);
    pr := (new.precio_publico, new.precio_reventa) is distinct from (old.precio_publico, old.precio_reventa);
  end if;
  if cm and not public.tiene_permiso('productos.costos') then raise exception 'Sin permiso para editar costos o márgenes'; end if;
  if pr and not public.tiene_permiso('productos.precios') then raise exception 'Sin permiso para editar precios'; end if;
  return new;
end $$;
drop trigger if exists trg_guardia_campos on public.precios;
create trigger trg_guardia_campos before insert or update on public.precios
  for each row execute function public.guardia_campos_precios();

-- 5) Vendedor que edita precios pero NO ve costos: cambia precios por esta función (no toca la tabla).
create or replace function public.fijar_precios(p_id_producto int, p_publico numeric, p_reventa numeric) returns void
language plpgsql security definer set search_path to 'public' as $$
begin
  if not public.tiene_permiso('productos.precios') then raise exception 'Sin permiso para editar precios'; end if;
  if p_publico < 0 or p_reventa < 0 then raise exception 'Precio inválido'; end if;
  update public.precios set precio_publico = p_publico, precio_reventa = p_reventa, fecha_actualizacion = now() where id_producto = p_id_producto;
  if not found then insert into public.precios (id_producto, precio_publico, precio_reventa) values (p_id_producto, p_publico, p_reventa); end if;
end $$;
revoke all on function public.fijar_precios(int, numeric, numeric) from public, anon;
grant execute on function public.fijar_precios(int, numeric, numeric) to authenticated;
