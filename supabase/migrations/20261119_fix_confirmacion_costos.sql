-- 20261119_fix_confirmacion_costos.sql
-- CORRECCION: en esta base comprobantes_compra.confirmacion_costos es jsonb, no timestamptz.
-- La funcion del efecto Costo intentaba escribir now() y fallaba con:
-- "column confirmacion_costos is of type jsonb but expression is of type timestamp with time zone".
-- Mismo firma (6 parametros) y misma logica; solo cambia la escritura del flag.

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
  if v_estado not in ('CARGADO','REVISAR','BORRADOR') then raise exception 'El comprobante ya esta en estado %', v_estado; end if;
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

  if p_accion = 'APROBAR' and coalesce(p_costo, coalesce((select imputa_costo from comprobantes_compra where id_comprobante = p_id), true)) then
    for r in
      select distinct on (i.id_producto) i.id_producto,
             round(i.importe_total / nullif(i.cantidad, 0) / nullif(i.factor_unidad, 0), 2) as costo_comprobante
        from items_compra i
        join comprobantes_compra c using (id_comprobante)
        join productos p on p.id_producto = i.id_producto
       where i.id_comprobante = p_id
         and i.id_producto is not null and i.cantidad > 0 and i.importe_total > 0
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
        values (r.id_producto, coalesce(v_ant, 0), r.costo_comprobante,
                'COMPRA ' || (select numero_comprobante from comprobantes_compra where id_comprobante = p_id), v_user);
      v_c := v_c + 1;
    end loop;
    -- jsonb, NO timestamp
    update comprobantes_compra
       set confirmacion_costos = jsonb_build_object('aplicado', true, 'fecha', now(), 'usuario', v_user, 'productos', v_c)
     where id_comprobante = p_id
       and (confirmacion_costos is null or confirmacion_costos = 'null'::jsonb);
  end if;

  return case when p_accion = 'APROBAR' then 'APROBADO' else 'REVISAR' end;
end $function$;
