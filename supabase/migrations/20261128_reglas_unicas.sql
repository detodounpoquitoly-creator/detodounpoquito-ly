-- Paso 2 — Reglas únicas.
-- Fuente única de efectos: regla_impacto_proveedor (proveedor + tipo) con
-- accion_cta_cte / accion_stock (suma|resta|sin_accion) y accion_costo (suma|sin_accion), NOT NULL + CHECK.
-- Quedan SIN USO (no se borran): proveedores.documento_cta_cte, proveedores.afecta_stock,
-- regla_impacto_proveedor.afecta_cta_cte / afecta_stock, tipos_comprobante.movimiento.
-- Sin regla para proveedor + tipo = sin efecto (va a Revisión). Tipo "X" / "COMPROBANTE X": no se completa (lo decide Ly).

begin;

-- 1) Completar reglas con acciones vacías, con la lógica actual (afecta_* + signo del tipo: haber = resta).
update regla_impacto_proveedor r set
  accion_cta_cte = coalesce(r.accion_cta_cte,
    case when r.afecta_cta_cte then case when t.movimiento = 'haber' then 'resta' else 'suma' end else 'sin_accion' end),
  accion_stock = coalesce(r.accion_stock,
    case when r.afecta_stock then case when t.movimiento = 'haber' then 'resta' else 'suma' end else 'sin_accion' end),
  accion_costo = coalesce(r.accion_costo, 'sin_accion'),
  actualizado_por = coalesce(r.actualizado_por, 'migracion 20261128_reglas_unicas'),
  actualizado_at = now()
from tipos_comprobante t
where t.nombre = r.tipo_comprobante
  and (r.accion_cta_cte is null or r.accion_stock is null or r.accion_costo is null);

-- 2) Crear las reglas que faltan para comprobantes ya cargados, con la lógica del trigger viejo
--    (proveedores.documento_cta_cte / afecta_stock). Solo tipos que existen en tipos_comprobante (FK).
insert into regla_impacto_proveedor (id_proveedor, tipo_comprobante, afecta_cta_cte, afecta_stock,
                                     accion_cta_cte, accion_stock, accion_costo, actualizado_por, actualizado_at)
select x.id_proveedor, x.tipo_comprobante, x.cta, x.stk,
       case when x.cta then case when x.movimiento = 'haber' then 'resta' else 'suma' end else 'sin_accion' end,
       case when x.stk then case when x.movimiento = 'haber' then 'resta' else 'suma' end else 'sin_accion' end,
       'sin_accion', 'migracion 20261128_reglas_unicas', now()
from (
  select d.id_proveedor, d.tipo_comprobante, d.movimiento, d.cta,
         case when d.tipo_comprobante like 'NOTA%' or d.tipo_comprobante like 'RECIBO%'
                   or d.tipo_comprobante in ('PAGO','TRANSFERENCIA','PRESUPUESTO','PEDIDO','TICKET') then false
              else d.cta and coalesce(d.p_stock, true) end as stk
  from (
    select distinct c.id_proveedor, c.tipo_comprobante, t.movimiento, p.afecta_stock as p_stock,
           case when c.tipo_comprobante like 'NOTA%' then true
                when c.tipo_comprobante like 'REMITO%' then coalesce(p.documento_cta_cte,'FACTURA') = 'REMITO'
                when c.tipo_comprobante like 'FACTURA%' then coalesce(p.documento_cta_cte,'FACTURA') <> 'REMITO'
                when c.tipo_comprobante in ('PAGO','TRANSFERENCIA') or c.tipo_comprobante like 'RECIBO%' then true
                when c.tipo_comprobante in ('PRESUPUESTO','PEDIDO','TICKET') then false
                else coalesce(p.documento_cta_cte,'FACTURA') <> 'REMITO' end as cta
    from comprobantes_compra c
    join proveedores p on p.id_proveedor = c.id_proveedor
    join tipos_comprobante t on t.nombre = c.tipo_comprobante
    where not exists (select 1 from regla_impacto_proveedor r
                       where r.id_proveedor = c.id_proveedor and r.tipo_comprobante = c.tipo_comprobante)
  ) d
) x
on conflict (id_proveedor, tipo_comprobante) do nothing;

-- 3) Requeridos + CHECK. afecta_* deja de ser requerido (sin uso).
alter table regla_impacto_proveedor
  alter column accion_cta_cte set not null,
  alter column accion_stock set not null,
  alter column accion_costo set not null,
  alter column accion_costo set default 'sin_accion',
  alter column afecta_cta_cte drop not null,
  alter column afecta_stock drop not null;

alter table regla_impacto_proveedor drop constraint if exists regla_impacto_proveedor_accion_costo_check;
alter table regla_impacto_proveedor add constraint regla_impacto_proveedor_accion_costo_check
  check (accion_costo in ('suma','sin_accion'));

comment on column regla_impacto_proveedor.afecta_cta_cte is 'SIN USO desde 20261128_reglas_unicas: usar accion_cta_cte';
comment on column regla_impacto_proveedor.afecta_stock is 'SIN USO desde 20261128_reglas_unicas: usar accion_stock';
comment on column proveedores.documento_cta_cte is 'SIN USO desde 20261128_reglas_unicas: usar regla_impacto_proveedor';
comment on column proveedores.afecta_stock is 'SIN USO desde 20261128_reglas_unicas: usar regla_impacto_proveedor';
comment on column tipos_comprobante.movimiento is 'SIN USO para efectos desde 20261128_reglas_unicas: usar regla_impacto_proveedor';

-- 4) Trigger: imputa_* sale solo de la regla. Sin regla = sin efecto.
create or replace function public.calc_imputa_cta_cte()
 returns trigger
 language plpgsql
 set search_path to 'public', 'extensions', 'pg_temp'
as $function$
declare rg record;
begin
  if tg_op = 'UPDATE'
     and new.tipo_comprobante is not distinct from old.tipo_comprobante
     and new.id_proveedor is not distinct from old.id_proveedor then
    return new;
  end if;
  select accion_cta_cte, accion_stock, accion_costo into rg
    from regla_impacto_proveedor
   where id_proveedor = new.id_proveedor and tipo_comprobante = new.tipo_comprobante;
  if found then
    new.imputa_cta_cte := rg.accion_cta_cte <> 'sin_accion';
    new.imputa_stock   := rg.accion_stock   <> 'sin_accion';
    new.imputa_costo   := rg.accion_costo   <> 'sin_accion';
  else
    new.imputa_cta_cte := false;
    new.imputa_stock   := false;
    new.imputa_costo   := false;
  end if;
  return new;
end $function$;

-- 5) Signo de cuenta corriente: solo la regla (suma +1, resta -1, sin regla o sin_accion 0).
create or replace function public.signo_cta_cte_comprobante(p_id_proveedor integer, p_tipo text)
 returns smallint
 language sql
 stable
 set search_path to 'public'
as $function$
  select coalesce(
    (select case accion_cta_cte when 'suma' then 1 when 'resta' then -1 else 0 end::smallint
       from regla_impacto_proveedor
      where id_proveedor = p_id_proveedor and tipo_comprobante = p_tipo),
    0::smallint)
$function$;

-- 6) fijar_accion_proveedor_tipo: una sola firma (7 args). Se quita la de 6 (ambigua con la de 7).
drop function if exists public.fijar_accion_proveedor_tipo(integer, text, text, text, text, text);

create or replace function public.fijar_accion_proveedor_tipo(p_id_proveedor integer, p_tipo text, p_accion_cta text,
  p_accion_stock text, p_usuario text, p_motivo text default null::text, p_accion_costo text default 'sin_accion'::text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare ant regla_impacto_proveedor%rowtype; ant_found boolean;
begin
  if p_accion_cta not in ('suma','resta','sin_accion')
     or p_accion_stock not in ('suma','resta','sin_accion')
     or p_accion_costo not in ('suma','sin_accion') then
    raise exception 'Acción inválida';
  end if;
  if not exists (select 1 from tipos_comprobante where nombre = p_tipo) then
    raise exception 'Tipo inexistente';
  end if;
  select * into ant from regla_impacto_proveedor where id_proveedor = p_id_proveedor and tipo_comprobante = p_tipo;
  ant_found := found;
  insert into regla_impacto_proveedor (id_proveedor, tipo_comprobante, accion_cta_cte, accion_stock, accion_costo, actualizado_por, actualizado_at)
  values (p_id_proveedor, p_tipo, p_accion_cta, p_accion_stock, p_accion_costo, p_usuario, now())
  on conflict (id_proveedor, tipo_comprobante) do update set
    accion_cta_cte = excluded.accion_cta_cte,
    accion_stock = excluded.accion_stock,
    accion_costo = excluded.accion_costo,
    actualizado_por = excluded.actualizado_por,
    actualizado_at = now();
  insert into regla_impacto_historial (id_proveedor, tipo_comprobante, antes_cta_cte, despues_cta_cte, antes_stock, despues_stock, usuario, motivo)
  values (p_id_proveedor, p_tipo,
          case when ant_found then ant.accion_cta_cte <> 'sin_accion' end, p_accion_cta <> 'sin_accion',
          case when ant_found then ant.accion_stock <> 'sin_accion' end, p_accion_stock <> 'sin_accion',
          p_usuario, coalesce(p_motivo, 'fijar acción ' || p_accion_cta || '/' || p_accion_stock || '/' || p_accion_costo));
  return jsonb_build_object('estado','fijado','accion_cta_cte',p_accion_cta,'accion_stock',p_accion_stock,'accion_costo',p_accion_costo);
end $function$;

-- 7) corregir_impacto_comprobante: signo y "antes" desde la regla; ya no lee tipos_comprobante.movimiento ni afecta_*.
create or replace function public.corregir_impacto_comprobante(p_id integer, p_cta boolean, p_stock boolean, p_usuario text,
  p_motivo text default null::text, p_costo boolean default null::boolean)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public', 'extensions', 'pg_temp'
as $function$
declare
  c comprobantes_compra%rowtype; sgn integer; sgn_rev integer; prev numeric; nuevo numeric;
  m record; cnt integer := 0; delta numeric; ant_cc boolean; ant_st boolean; ref text; st_res numeric;
  acc_cta text; acc_stk text; acc_cto text; v_costo boolean; r record; v_cc int := 0; v_cr int := 0; v_omit int := 0;
begin
  select * into c from comprobantes_compra where id_comprobante = p_id for update;
  if not found then raise exception 'Comprobante inexistente'; end if;
  v_costo := coalesce(p_costo, c.imputa_costo);
  if c.imputa_cta_cte is not distinct from p_cta and c.imputa_stock is not distinct from p_stock
     and c.imputa_costo is not distinct from v_costo then
    return jsonb_build_object('estado','sin_cambios');
  end if;
  ref := c.numero_comprobante;

  select accion_cta_cte, accion_stock, accion_costo into acc_cta, acc_stk, acc_cto
    from regla_impacto_proveedor where id_proveedor = c.id_proveedor and tipo_comprobante = c.tipo_comprobante;
  if p_cta is true and coalesce(acc_cta, 'sin_accion') not in ('suma','resta') then
    raise exception 'Sin acción de cuenta corriente para proveedor % tipo %', c.id_proveedor, c.tipo_comprobante;
  end if;
  sgn := case when acc_cta = 'resta' then -1 else 1 end;
  -- Reversa: el signo con que se aplicó; si no quedó guardado, el de la regla.
  sgn_rev := coalesce(c.signo_cta_cte, case when acc_cta = 'resta' then -1 else 1 end);

  if c.imputa_cta_cte is true and p_cta is distinct from true and c.cta_cte_aplicada_at is not null then
    select coalesce((select saldo_resultante from movimientos_cuenta_proveedor where id_proveedor = c.id_proveedor order by fecha_registro desc, id_movimiento_cc desc limit 1), 0) into prev;
    nuevo := prev - sgn_rev * c.total_comprobante;
    insert into movimientos_cuenta_proveedor (id_proveedor, tipo, concepto, referencia_id, importe, saldo_resultante, usuario_responsable, fecha_operacion, fecha_registro, es_credito)
    values (c.id_proveedor, case when sgn_rev > 0 then 'CREDITO' else 'DEBITO' end, 'Corrección reversa ' || ref, ref, c.total_comprobante, nuevo, p_usuario, current_date, now(), false);
    insert into cuentas_proveedor (id_proveedor, saldo_deuda, fecha_actualizacion) values (c.id_proveedor, nuevo, now())
      on conflict (id_proveedor) do update set saldo_deuda = excluded.saldo_deuda, fecha_actualizacion = now();
    update comprobantes_compra set cta_cte_aplicada_at = null, signo_cta_cte = null where id_comprobante = p_id;
  end if;

  if p_cta is true and c.imputa_cta_cte is distinct from true then
    select coalesce((select saldo_resultante from movimientos_cuenta_proveedor where id_proveedor = c.id_proveedor order by fecha_registro desc, id_movimiento_cc desc limit 1), 0) into prev;
    nuevo := prev + sgn * c.total_comprobante;
    insert into movimientos_cuenta_proveedor (id_proveedor, tipo, concepto, referencia_id, importe, saldo_resultante, usuario_responsable, fecha_operacion, fecha_registro, es_credito)
    values (c.id_proveedor, case when sgn > 0 then 'DEBITO' else 'CREDITO' end, 'Corrección aplicada ' || ref, ref, c.total_comprobante, nuevo, p_usuario, current_date, now(), false);
    insert into cuentas_proveedor (id_proveedor, saldo_deuda, fecha_actualizacion) values (c.id_proveedor, nuevo, now())
      on conflict (id_proveedor) do update set saldo_deuda = excluded.saldo_deuda, fecha_actualizacion = now();
    update comprobantes_compra set cta_cte_aplicada_at = now(), signo_cta_cte = sgn where id_comprobante = p_id;
  end if;

  if c.imputa_stock is true and p_stock is distinct from true then
    for m in
      select * from movimientos_stock
       where (origen = 'COMPRA' and referencia_id = p_id::text)
          or referencia_id like 'comprobante:' || p_id::text || ':item:%'
       order by id_movimiento
    loop
      delta := case when m.tipo_movimiento = 'ENTRADA' then -m.cantidad else m.cantidad end;
      update productos set stock_actual = stock_actual + delta where id_producto = m.id_producto returning stock_actual into st_res;
      insert into movimientos_stock (id_producto, tipo_movimiento, cantidad, stock_resultante, origen, referencia_id, usuario_responsable, fecha_registro)
      values (m.id_producto, case when delta < 0 then 'SALIDA' else 'ENTRADA' end, abs(m.cantidad), st_res, 'REVERSA_COMPRA', p_id::text, p_usuario, now());
      cnt := cnt + 1;
    end loop;
  end if;

  if v_costo is true and c.imputa_costo is distinct from true
     and c.estado = 'APROBADO' and c.tipo_comprobante !~~* 'NOTA_%' then
    for r in
      select distinct on (i.id_producto) i.id_producto,
             round(i.precio_unitario / coalesce(nullif(i.factor_unidad, 0), 1), 2) as x_bruto,
             round((1 - i.importe_total / nullif(i.precio_unitario * i.cantidad, 0)) * 100, 2) as d_pct
        from items_compra i
       where i.id_comprobante = p_id and i.id_producto is not null and i.cantidad > 0
         and i.importe_total > 0 and i.precio_unitario > 0 and i.importe_total / i.cantidad >= 5
       order by i.id_producto, i.id_item desc
    loop
      select nullif(costo_base, 0) into prev from productos where id_producto = r.id_producto;
      if prev is distinct from r.x_bruto then
        update productos set costo_base = r.x_bruto,
               descuento_pct = case when coalesce(r.d_pct, 0) > 0 and r.d_pct <= 40 then r.d_pct else descuento_pct end
         where id_producto = r.id_producto;
        perform recalcular_producto(r.id_producto);
        insert into historial_costos (id_producto, costo_anterior, costo_nuevo, origen_cambio, usuario_responsable)
        values (r.id_producto, coalesce(prev, 0), r.x_bruto, 'COMPRA ' || ref, p_usuario);
        v_cc := v_cc + 1;
      end if;
    end loop;
    update comprobantes_compra set confirmacion_costos = jsonb_build_object('aplicado', true, 'fecha', now(), 'usuario', p_usuario, 'productos', v_cc) where id_comprobante = p_id;
  end if;

  if c.imputa_costo is true and v_costo is distinct from true
     and coalesce((c.confirmacion_costos ->> 'aplicado')::boolean, false) then
    for r in
      select distinct on (h.id_producto) h.id_producto, h.costo_anterior, h.costo_nuevo
        from historial_costos h
       where h.origen_cambio = 'COMPRA ' || ref
       order by h.id_producto, h.id_historial desc
    loop
      if exists (select 1 from productos where id_producto = r.id_producto and costo_base = r.costo_nuevo) then
        update productos set costo_base = r.costo_anterior where id_producto = r.id_producto;
        perform recalcular_producto(r.id_producto);
        insert into historial_costos (id_producto, costo_anterior, costo_nuevo, origen_cambio, usuario_responsable)
        values (r.id_producto, r.costo_nuevo, r.costo_anterior, 'REVERSA COMPRA ' || ref, p_usuario);
        v_cr := v_cr + 1;
      else
        v_omit := v_omit + 1;
      end if;
    end loop;
    update comprobantes_compra set confirmacion_costos = null where id_comprobante = p_id;
  end if;

  ant_cc := case when acc_cta is not null then acc_cta <> 'sin_accion' end;
  ant_st := case when acc_stk is not null then acc_stk <> 'sin_accion' end;
  update comprobantes_compra set imputa_cta_cte = p_cta, imputa_stock = p_stock, imputa_costo = v_costo where id_comprobante = p_id;
  insert into regla_impacto_proveedor (id_proveedor, tipo_comprobante, accion_cta_cte, accion_stock, accion_costo, actualizado_por, actualizado_at)
  values (c.id_proveedor, c.tipo_comprobante,
          case when p_cta is true then acc_cta else 'sin_accion' end,
          case when p_stock is true then case when acc_stk in ('suma','resta') then acc_stk else 'suma' end else 'sin_accion' end,
          case when v_costo is true then 'suma' else 'sin_accion' end,
          p_usuario, now())
  on conflict (id_proveedor, tipo_comprobante) do update set
    accion_cta_cte = excluded.accion_cta_cte, accion_stock = excluded.accion_stock, accion_costo = excluded.accion_costo,
    actualizado_por = excluded.actualizado_por, actualizado_at = now();
  insert into regla_impacto_historial (id_proveedor, tipo_comprobante, antes_cta_cte, despues_cta_cte, antes_stock, despues_stock, usuario, motivo)
  values (c.id_proveedor, c.tipo_comprobante, ant_cc, p_cta, ant_st, p_stock, p_usuario, coalesce(p_motivo, 'corrección comprobante ' || p_id));

  return jsonb_build_object('estado','corregido','reversas_stock',cnt,'cta_cte',p_cta,'stock',p_stock,'costo',v_costo,
    'costos_aplicados',v_cc,'costos_revertidos',v_cr,'costos_omitidos',v_omit,'signo_cta_cte', case when p_cta is true then sgn else null end);
end $function$;

commit;

-- Control (solo lectura, correr después):
-- select count(*) filter (where accion_cta_cte is null or accion_stock is null or accion_costo is null) as vacias, count(*) from regla_impacto_proveedor;
-- select distinct c.id_proveedor, c.tipo_comprobante from comprobantes_compra c
--  where not exists (select 1 from regla_impacto_proveedor r where r.id_proveedor=c.id_proveedor and r.tipo_comprobante=c.tipo_comprobante);
