-- El permiso "drive" existe en la app (lib/secciones.ts) pero no estaba en el check de perfiles:
-- dar de alta un vendedor con Drive tildado fallaba con perfiles_permisos_validos.
alter table public.perfiles drop constraint if exists perfiles_permisos_validos;
alter table public.perfiles add constraint perfiles_permisos_validos check (permisos <@ array[
  'stock','ventas','pedidos','productos','ofertas','ingreso','compras','proveedores','propuestas','drive',
  'productos.datos','productos.imagen','productos.stock','productos.publicar','productos.precios','productos.costos'
]::text[]);
