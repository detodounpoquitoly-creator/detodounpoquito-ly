-- 20261119_proveedor_columnas_y_costo.sql
-- Ly: tabla Proveedor (Columnas) + tercer efecto (Costo) por proveedor y tipo.
-- Fecha = fecha del saldo (cuentas_proveedor.fecha_actualizacion), no hace falta columna nueva.

-- Ejecutar en el SQL Editor de Supabase (dtup-petshop).

alter table public.proveedores add column if not exists celular text;
alter table public.proveedores add column if not exists contacto text;
alter table public.proveedores add column if not exists nota text;
alter table public.proveedores add column if not exists fecha_modificacion timestamptz;
alter table public.proveedores add column if not exists usuario_modificacion text;

alter table public.regla_impacto_proveedor add column if not exists accion_costo text default 'sin_accion';

-- Misma funcion que hoy, con el tercer efecto al final (con default) para no romper
-- las llamadas existentes de /api/revision/accion y del Apps Script.
create or replace function public.fijar_accion_proveedor_tipo(
  p_id_proveedor integer,
  p_tipo text,
  p_accion_cta text,
  p_accion_stock text,
  p_usuario text,
  p_motivo text default null::text,
  p_accion_costo text default 'sin_accion'
) returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare ant regla_impacto_proveedor%rowtype; ant_found boolean;
begin
  if p_accion_cta not in ('suma','resta','sin_accion')
     or p_accion_stock not in ('suma','resta','sin_accion')
     or p_accion_costo not in ('suma','resta','sin_accion') then
    raise exception 'Acción inválida';
  end if;
  if not exists (select 1 from tipos_comprobante where nombre = p_tipo) then
    raise exception 'Tipo inexistente';
  end if;
  select * into ant from regla_impacto_proveedor
   where id_proveedor = p_id_proveedor and tipo_comprobante = p_tipo;
  ant_found := found;
  insert into regla_impacto_proveedor
    (id_proveedor, tipo_comprobante, afecta_cta_cte, afecta_stock, accion_cta_cte, accion_stock, accion_costo, actualizado_por, actualizado_at)
  values
    (p_id_proveedor, p_tipo, p_accion_cta <> 'sin_accion', p_accion_stock <> 'sin_accion',
     p_accion_cta, p_accion_stock, p_accion_costo, p_usuario, now())
  on conflict (id_proveedor, tipo_comprobante) do update set
    afecta_cta_cte = excluded.afecta_cta_cte,
    afecta_stock = excluded.afecta_stock,
    accion_cta_cte = excluded.accion_cta_cte,
    accion_stock = excluded.accion_stock,
    accion_costo = excluded.accion_costo,
    actualizado_por = excluded.actualizado_por,
    actualizado_at = now();
  insert into regla_impacto_historial
    (id_proveedor, tipo_comprobante, antes_cta_cte, despues_cta_cte, antes_stock, despues_stock, usuario, motivo)
  values
    (p_id_proveedor, p_tipo,
     case when ant_found then ant.afecta_cta_cte end, p_accion_cta <> 'sin_accion',
     case when ant_found then ant.afecta_stock end, p_accion_stock <> 'sin_accion',
     p_usuario, coalesce(p_motivo, 'fijar acción ' || p_accion_cta || '/' || p_accion_stock || '/' || p_accion_costo));
  return jsonb_build_object('estado','fijado','accion_cta_cte',p_accion_cta,'accion_stock',p_accion_stock,'accion_costo',p_accion_costo);
end $function$;
