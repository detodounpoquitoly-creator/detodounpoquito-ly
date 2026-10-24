-- Bajas de costo: no se aplican solas, se confirman.
-- Regla: el costo es el del documento (comprobante o lista) de fecha más reciente, pero solo se aplica solo si sube
-- (o si el producto no tenía costo). Si baja, queda en v_costos_bajaron para que el administrador decida en
-- Productos (filtro "Costo bajó"): aplicar la baja, hacer una oferta, mantener el costo o marcarlo como error.
-- Cada decisión queda en costos_baja_decision y el aviso no vuelve para ese mismo documento.

create table if not exists public.costos_baja_decision (
  id bigint generated always as identity primary key,
  id_producto integer not null references public.productos(id_producto) on delete cascade,
  fuente text not null check (fuente in ('comprobante', 'lista')),
  documento text,
  fecha_fuente date not null,
  costo_fuente numeric(14,2) not null,
  costo_actual numeric(14,2) not null,
  decision text not null check (decision in ('APLICADA', 'OFERTA', 'MANTENER', 'ERROR')),
  nota text,
  usuario text,
  fecha timestamptz not null default now()
);
create index if not exists costos_baja_decision_producto on public.costos_baja_decision (id_producto, fecha_fuente);

alter table public.costos_baja_decision enable row level security;
drop policy if exists costos_baja_decision_admin on public.costos_baja_decision;
create policy costos_baja_decision_admin on public.costos_baja_decision for all
  using (public.es_admin() or public.tiene_permiso('productos.costos'))
  with check (public.es_admin() or public.tiene_permiso('productos.costos'));

-- Último documento de cada producto (comprobante aprobado o lista; a igual fecha manda el comprobante) cuando su
-- costo es más de 0,1% menor al actual (misma tolerancia que TOLERANCIA_LISTA) y todavía no hay decisión para él.
create or replace view public.v_costos_bajaron with (security_invoker = true) as
with docs as (
  select id_producto, 'comprobante'::text as fuente, numero_comprobante::text as documento, proveedor::text as proveedor,
         fecha_comprobante as fecha, costo_comprobante as costo
  from public.v_costos_comprobante
  union all
  (select distinct on (h.id_producto) h.id_producto, 'lista', h.numero_documento::text, pv.razon_social::text,
          h.fecha_documento, h.precio_unitario
   from public.historial_costos_producto h join public.proveedores pv using (id_proveedor)
   where h.tipo_fuente = 'lista'
   order by h.id_producto, h.fecha_documento desc, h.id_historial desc)
  union all
  -- Listas aplicadas a productos sin alias con el proveedor: no quedan en historial_costos_producto (su FK pide
  -- alias), solo en historial_costos ('LISTA <nombre>'). Sin esto, un comprobante más viejo pasaría por el último.
  (select distinct on (hc.id_producto) hc.id_producto, 'lista', substr(hc.origen_cambio, 7)::text, null::text,
          hc.fecha_registro::date, hc.costo_nuevo
   from public.historial_costos hc
   where hc.origen_cambio like 'LISTA %'
     and not exists (select 1 from public.historial_costos_producto h2 where h2.id_producto = hc.id_producto and h2.tipo_fuente = 'lista')
   order by hc.id_producto, hc.id_historial desc)
), ultimo as (
  select distinct on (id_producto) * from docs order by id_producto, fecha desc, fuente
)
select u.id_producto, u.fuente, u.documento, u.proveedor, u.fecha, round(u.costo, 2) as costo,
       pr.costo_unitario as costo_actual, round((u.costo / pr.costo_unitario - 1) * 100, 1) as variacion_pct
from ultimo u join public.precios pr using (id_producto)
where pr.costo_unitario > 0 and u.costo > 0 and u.costo < pr.costo_unitario * 0.999
  and not exists (
    select 1 from public.costos_baja_decision d
    where d.id_producto = u.id_producto and d.fecha_fuente = u.fecha and d.costo_fuente = round(u.costo, 2)
  );

-- Comprobantes: aplican el costo si sube o si no había; las bajas quedan en v_costos_bajaron.
create or replace function public.aplicar_costos_comprobantes(p_productos integer[])
 returns integer
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare r record; v_user text; v_n int := 0; v_ant numeric;
begin
  if not (public.es_admin() or public.tiene_permiso('productos.costos')) then raise exception 'No autorizado'; end if;
  select coalesce(nombre, auth.uid()::text) into v_user from perfiles where id = auth.uid();
  for r in select * from v_costos_comprobante where id_producto = any(p_productos) loop
    select costo_unitario into v_ant from precios where id_producto = r.id_producto;
    if not found then
      insert into precios (id_producto, costo_unitario) values (r.id_producto, r.costo_comprobante);
      v_ant := 0;
    elsif coalesce(v_ant, 0) = 0 or r.costo_comprobante > v_ant then
      update precios set costo_unitario = r.costo_comprobante, fecha_actualizacion = now() where id_producto = r.id_producto;
    else
      continue; -- igual o menor: si baja, se confirma desde v_costos_bajaron
    end if;
    insert into historial_costos (id_producto, costo_anterior, costo_nuevo, origen_cambio, usuario_responsable)
    values (r.id_producto, coalesce(v_ant,0), r.costo_comprobante, 'COMPRA '||r.numero_comprobante, v_user);
    v_n := v_n + 1;
  end loop;
  return v_n;
end $function$;
