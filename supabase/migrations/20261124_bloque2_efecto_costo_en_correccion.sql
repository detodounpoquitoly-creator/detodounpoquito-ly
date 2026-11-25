-- Bloque 2 (cierre): efecto Costo en corregir_impacto_comprobante, con datos reales solamente.
-- Se reemplaza la firma de 5 parámetros por una de 6 (p_costo al final, default null = no cambia) para no dejar
-- dos sobrecargas ambiguas; los llamadores de 5 argumentos siguen funcionando. NO toca fijar_accion_proveedor_tipo.
--   Aplicar costo (p_costo pasa a true, accion_costo = 'suma'): mismo criterio que resolver_comprobante —
--     costo_base = precio_unitario/factor (bruto, limpio), descuento_pct del renglón solo si 0 < d <= 40, recalcular_producto.
--   Revertir costo (p_costo pasa a false y el comprobante había aplicado costos): por cada producto, toma el último
--     historial_costos con origen 'COMPRA <numero>' y restaura costo_base = costo_anterior SOLO si costo_base sigue
--     siendo costo_nuevo. descuento_pct NO se restaura (historial_costos no lo guarda). Sin inventar valores.
--   accion_costo = 'resta' no tiene efecto definido: no aplica ni revierte costo.
--   Apagar un efecto deja accion_* = 'sin_accion'; activar stock sin acción previa usa 'suma'.
drop function if exists public.corregir_impacto_comprobante(integer, boolean, boolean, text, text);

create or replace function public.corregir_impacto_comprobante(p_id integer, p_cta boolean, p_stock boolean, p_usuario text, p_motivo text default null::text, p_costo boolean default null::boolean)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public', 'extensions', 'pg_temp'
as $function$
declare
  c comprobantes_compra%rowtype; mov text; sgn integer; sgn_rev integer; prev numeric; nuevo numeric;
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

  select accion_cta_cte, accion_stock, accion_costo into acc_cta, acc_stk, acc_cto from regla_impacto_proveedor where id_proveedor = c.id_proveedor and tipo_comprobante = c.tipo_comprobante;
  if p_cta is true and acc_cta not in ('suma','resta') then
    raise exception 'Sin acción de cuenta corriente para proveedor % tipo %', c.id_proveedor, c.tipo_comprobante;
  end if;
  if v_costo is true and c.imputa_costo is distinct from true and acc_cto not in ('suma','resta') then
    raise exception 'Sin acción de costo para proveedor % tipo %', c.id_proveedor, c.tipo_comprobante;
  end if;
  sgn := case when acc_cta = 'resta' then -1 else 1 end;

  select coalesce(movimiento,'debe') into mov from tipos_comprobante where nombre = c.tipo_comprobante;
  sgn_rev := coalesce(c.signo_cta_cte, case when mov = 'haber' then -1 else 1 end);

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

  -- Costo: aplicar (solo accion_costo = 'suma', comprobante APROBADO, no nota de crédito/débito).
  if v_costo is true and c.imputa_costo is distinct from true and acc_cto = 'suma'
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

  -- Costo: revertir (solo si el comprobante había aplicado costos y la acción es 'suma').
  if c.imputa_costo is true and v_costo is distinct from true and acc_cto = 'suma'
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

  select afecta_cta_cte, afecta_stock into ant_cc, ant_st from regla_impacto_proveedor where id_proveedor = c.id_proveedor and tipo_comprobante = c.tipo_comprobante;
  update comprobantes_compra set imputa_cta_cte = p_cta, imputa_stock = p_stock, imputa_costo = v_costo where id_comprobante = p_id;
  insert into regla_impacto_proveedor (id_proveedor, tipo_comprobante, afecta_cta_cte, afecta_stock, accion_cta_cte, accion_stock, accion_costo, actualizado_por, actualizado_at)
  values (c.id_proveedor, c.tipo_comprobante, p_cta, p_stock,
          case when p_cta is true then acc_cta else 'sin_accion' end,
          case when p_stock is true then case when acc_stk in ('suma','resta') then acc_stk else 'suma' end else 'sin_accion' end,
          case when v_costo is true then acc_cto else 'sin_accion' end,
          p_usuario, now())
  on conflict (id_proveedor, tipo_comprobante) do update set
    afecta_cta_cte = excluded.afecta_cta_cte, afecta_stock = excluded.afecta_stock,
    accion_cta_cte = excluded.accion_cta_cte, accion_stock = excluded.accion_stock, accion_costo = excluded.accion_costo,
    actualizado_por = excluded.actualizado_por, actualizado_at = now();
  insert into regla_impacto_historial (id_proveedor, tipo_comprobante, antes_cta_cte, despues_cta_cte, antes_stock, despues_stock, usuario, motivo)
  values (c.id_proveedor, c.tipo_comprobante, ant_cc, p_cta, ant_st, p_stock, p_usuario, coalesce(p_motivo, 'corrección comprobante ' || p_id));

  return jsonb_build_object('estado','corregido','reversas_stock',cnt,'cta_cte',p_cta,'stock',p_stock,'costo',v_costo,
    'costos_aplicados',v_cc,'costos_revertidos',v_cr,'costos_omitidos',v_omit,'signo_cta_cte', case when p_cta is true then sgn else null end);
end $function$;

revoke execute on function public.corregir_impacto_comprobante(integer, boolean, boolean, text, text, boolean) from public, anon;
grant execute on function public.corregir_impacto_comprobante(integer, boolean, boolean, text, text, boolean) to authenticated, service_role;
