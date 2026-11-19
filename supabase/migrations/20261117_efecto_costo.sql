-- 20261117_efecto_costo.sql
-- Efecto Costo: tercer efecto del comprobante (junto a Cuenta corriente y Stock).
-- Ly: al aprobar con el efecto costo activo, los costos del comprobante se aplican solos
-- con la misma regla de v_costos_comprobante (importe_total/cantidad/factor, >= 5, sin NC).

-- Ejecutar en el SQL Editor de Supabase (dtup-petshop).

alter table public.comprobantes_compra
  add column if not exists imputa_costo boolean not null default true;

-- Se saca la version vieja de 3 parametros (queda una sola funcion con efectos).
drop function if exists public.resolver_comprobante(integer, text, text);

create or replace function public.resolver_comprobante(
  p_id integer,
  p_accion text,
  p_nota text default null::text,
  p_cta_cte boolean default null::boolean,
  p_stock boolean default null::boolean,
  p_costo boolean default null::boolean
) returns text
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_user text;
  v_estado text;
  v_ant numeric;
  v_c int := 0;
  r record;
begin
  if not public.es_admin() then raise exception 'No autorizado'; end if;
  if p_accion not in ('APROBAR','REVISAR') then raise exception 'Accion invalida'; end if;
  select estado into v_estado from comprobantes_compra where id_comprobante = p_id for update;
  if not found then raise exception 'Comprobante inexistente'; end if;
  if v_estado not in ('CARGADO','REVISAR') then raise exception 'El comprobante ya esta en estado %', v_estado; end if;
  select coalesce(nombre, auth.uid()::text) into v_user from perfiles where id = auth.uid();
  update comprobantes_compra
     set estado = case when p_accion = 'APROBAR' then 'APROBADO' else 'REVISAR' end,
         nota_revision = nullif(trim(coalesce(p_nota, '')), ''),
         imputa_cta_cte = coalesce(p_cta_cte, imputa_cta_cte),
         imputa_stock = coalesce(p_stock, imputa_stock),
         imputa_costo = coalesce(p_costo, imputa_costo),
         aprobado_por = case when p_accion = 'APROBAR' then v_user else aprobado_por end,
         fecha_aprobacion = case when p_accion = 'APROBAR' then now() else fecha_aprobacion end
   where id_comprobante = p_id;

  -- Efecto costo: al aprobar, aplica los costos de este comprobante (misma regla que v_costos_comprobante).
  if p_accion = 'APROBAR' and coalesce(p_costo, coalesce((select imputa_costo from comprobantes_compra where id_comprobante = p_id), true)) then
    for r in
      select distinct on (i.id_producto) i.id_producto,
             round(i.importe_total / nullif(i.cantidad, 0) / nullif(i.factor_unidad, 0), 2) as costo_comprobante
        from items_compra i
        join comprobantes_compra c using (id_comprobante)
        join productos p on p.id_producto = i.id_producto
       where i.id_comprobante = p_id
         and i.id_producto is not null
         and i.cantidad > 0
         and i.importe_total > 0
         and c.tipo_comprobante !~~* 'NOTA_%'
         and i.importe_total / i.cantidad >= 5
       order by i.id_producto, i.id_item desc
    loop
      select costo_unitario into v_ant from precios where id_producto = r.id_producto;
      if not found then
        insert into precios (id_producto, costo_unitario) values (r.id_producto, r.costo_comprobante);
        v_ant := 0;
      elsif v_ant is distinct from r.costo_comprobante then
        update precios set costo_unitario = r.costo_comprobante, fecha_actualizacion = now() where id_producto = r.id_producto;
      else
        continue;
      end if;
      insert into historial_costos (id_producto, costo_anterior, costo_nuevo, origen_cambio, usuario_responsable)
        values (r.id_producto, coalesce(v_ant, 0), r.costo_comprobante, 'COMPRA ' || (select numero_comprobante from comprobantes_compra where id_comprobante = p_id), v_user);
      v_c := v_c + 1;
    end loop;
    update comprobantes_compra set confirmacion_costos = now()
     where id_comprobante = p_id and confirmacion_costos is null;
  end if;

  return case when p_accion = 'APROBAR' then 'APROBADO' else 'REVISAR' end;
end $function$;

-- La pantalla de revision necesita el efecto en su payload.
create or replace function public.revision_comprobantes(p_estados text[] default array['CARGADO'::text, 'REVISAR'::text])
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
begin
  if not public.es_admin() then raise exception 'No autorizado'; end if;
  return coalesce((
    select jsonb_agg(row_to_json(t) order by t.fecha_comprobante desc, t.id_comprobante desc)
      from (
        select c.id_comprobante, c.estado, c.tipo_comprobante, c.numero_comprobante, c.fecha_comprobante,
               c.subtotal, c.total_iva, c.total_percepciones, c.total_comprobante, c.nota_revision,
               c.imputa_cta_cte, c.imputa_stock, c.imputa_costo,
               p.razon_social as proveedor, p.cuit as proveedor_cuit,
               (select a.id_archivo_drive from archivos_procesados a where a.id_comprobante = c.id_comprobante limit 1) as id_archivo_drive,
               (select a.nombre from archivos_procesados a where a.id_comprobante = c.id_comprobante limit 1) as nombre_archivo,
               (select coalesce(jsonb_agg(jsonb_build_object('id_item', i.id_item, 'codigo', i.codigo_proveedor, 'descripcion', i.descripcion_original, 'cantidad', i.cantidad, 'precio', i.precio_unitario, 'dto', i.descuento_pct, 'importe', i.importe_total) order by i.id_item), '[]'::jsonb)
                  from items_compra i where i.id_comprobante = c.id_comprobante) as items
          from comprobantes_compra c
          left join proveedores p on p.id_proveedor = c.id_proveedor
         where c.estado = any(p_estados)
      ) t
  ), '[]'::jsonb);
end $function$;
