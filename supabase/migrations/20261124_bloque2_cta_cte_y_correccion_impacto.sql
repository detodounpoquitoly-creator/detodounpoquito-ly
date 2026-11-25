-- Bloque 2: aplicar_cta_cte sin exclusión de proveedor + corregir_impacto_comprobante con reversa de stock completa
-- y regla_impacto_proveedor sincronizada. Firmas SIN cambios (no se crean ni borran sobrecargas).
-- No toca datos históricos: solo redefine funciones.

-- 1) aplicar_cta_cte: definición viva (p_simular, p_id_comprobante) sin el filtro `id_proveedor <> 3`.
--    El signo sale de signo_cta_cte_comprobante (accion_cta_cte por proveedor+tipo; respaldo: movimiento del tipo).
create or replace function public.aplicar_cta_cte(p_simular boolean default true, p_id_comprobante integer default null::integer)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare r record; v_saldo numeric; v_prov int := -1; v_user text; v_ya boolean; v_signo smallint; v_tipo_mov text;
  v_n int := 0; v_total numeric := 0; v_marcados int := 0; v_omit jsonb := '[]'::jsonb;
begin
  if not public.es_admin() then raise exception 'No autorizado'; end if;
  select coalesce(nombre, auth.uid()::text) into v_user from perfiles where id = auth.uid();
  for r in
    select c.* from comprobantes_compra c
    where c.estado = 'APROBADO' and coalesce(c.imputa_cta_cte,false) and c.cta_cte_aplicada_at is null
      and (p_id_comprobante is null or c.id_comprobante = p_id_comprobante)
    order by c.id_proveedor, c.fecha_comprobante, c.id_comprobante
  loop
    if r.id_proveedor <> v_prov then
      v_prov := r.id_proveedor;
      select coalesce((select saldo_deuda from cuentas_proveedor where id_proveedor = v_prov),
                      (select saldo_resultante from movimientos_cuenta_proveedor where id_proveedor = v_prov order by id_movimiento_cc desc limit 1), 0) into v_saldo;
      if not p_simular and not exists (select 1 from cuentas_proveedor where id_proveedor = v_prov) then
        insert into cuentas_proveedor (id_proveedor, saldo_deuda) values (v_prov, v_saldo);
      end if;
    end if;
    v_signo := public.signo_cta_cte_comprobante(r.id_proveedor, r.tipo_comprobante);
    if v_signo = 0 then
      v_omit := v_omit || jsonb_build_object('id_comprobante', r.id_comprobante, 'tipo', r.tipo_comprobante);
      continue;
    end if;
    v_ya := exists (select 1 from movimientos_cuenta_proveedor m where m.id_proveedor = r.id_proveedor and m.referencia_id = r.numero_comprobante);
    if v_ya then
      v_marcados := v_marcados + 1;
      if not p_simular then update comprobantes_compra set cta_cte_aplicada_at = now() where id_comprobante = r.id_comprobante; end if;
      continue;
    end if;
    v_tipo_mov := case when v_signo > 0 then 'DEBITO'
                       when r.tipo_comprobante in ('TRANSFERENCIA','PAGO') or r.tipo_comprobante like 'RECIBO%' then 'PAGO'
                       else 'CREDITO' end;
    v_saldo := v_saldo + v_signo * r.total_comprobante;
    v_n := v_n + 1;
    v_total := v_total + v_signo * r.total_comprobante;
    if not p_simular then
      insert into movimientos_cuenta_proveedor (id_proveedor, tipo, concepto, referencia_id, importe, saldo_resultante, usuario_responsable, fecha_operacion)
      values (r.id_proveedor, v_tipo_mov,
              case v_tipo_mov when 'PAGO' then 'Transferencias ' when 'CREDITO' then 'Nota de crédito ' else 'Comprobante ' end || r.numero_comprobante,
              r.numero_comprobante, r.total_comprobante, v_saldo, v_user, r.fecha_comprobante);
      update cuentas_proveedor set saldo_deuda = v_saldo, fecha_actualizacion = now() where id_proveedor = r.id_proveedor;
      update comprobantes_compra set cta_cte_aplicada_at = now(), signo_cta_cte = v_signo where id_comprobante = r.id_comprobante;
    end if;
  end loop;
  if not p_simular then
    insert into auditoria (modulo, accion, descripcion, usuario_responsable)
    values ('PROVEEDORES', 'APLICAR_CTA_CTE', v_n||' comprobantes aplicados, neto $'||v_total, v_user);
  end if;
  return jsonb_build_object('simulacion', p_simular, 'comprobantes', v_n, 'ya_estaban', v_marcados, 'deuda_neta', v_total, 'omitidos', v_omit);
end $function$;

-- 2) corregir_impacto_comprobante (misma firma). Cambios respecto de la versión viva:
--    a) la reversa de stock cubre también movimientos con referencia 'comprobante:<id>:item:<n>';
--    b) al guardar regla_impacto_proveedor, accion_cta_cte / accion_stock quedan alineadas con afecta_*:
--       quitar un efecto => 'sin_accion'; activar stock sin acción previa => 'suma' (así se ingresa el stock hoy).
--    El efecto Costo (imputa_costo / accion_costo) NO se modifica aquí: revertirlo exige restaurar costo_base y
--    descuento_pct previos, que no se guardan en historial_costos.
create or replace function public.corregir_impacto_comprobante(p_id integer, p_cta boolean, p_stock boolean, p_usuario text, p_motivo text default null::text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public', 'extensions', 'pg_temp'
as $function$
declare
  c comprobantes_compra%rowtype; mov text; sgn integer; sgn_rev integer; prev numeric; nuevo numeric;
  m record; cnt integer := 0; delta numeric; ant_cc boolean; ant_st boolean; ref text; st_res numeric;
  acc_cta text; acc_stk text;
begin
  select * into c from comprobantes_compra where id_comprobante = p_id for update;
  if not found then raise exception 'Comprobante inexistente'; end if;
  if c.imputa_cta_cte is not distinct from p_cta and c.imputa_stock is not distinct from p_stock then
    return jsonb_build_object('estado','sin_cambios');
  end if;
  ref := c.numero_comprobante;

  select accion_cta_cte, accion_stock into acc_cta, acc_stk from regla_impacto_proveedor where id_proveedor = c.id_proveedor and tipo_comprobante = c.tipo_comprobante;
  if p_cta is true and acc_cta not in ('suma','resta') then
    raise exception 'Sin acción de cuenta corriente para proveedor % tipo %', c.id_proveedor, c.tipo_comprobante;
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

  -- Reversa de stock: movimientos directos del comprobante (origen COMPRA) y los de cada renglón ('comprobante:<id>:item:<n>').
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

  select afecta_cta_cte, afecta_stock into ant_cc, ant_st from regla_impacto_proveedor where id_proveedor = c.id_proveedor and tipo_comprobante = c.tipo_comprobante;
  update comprobantes_compra set imputa_cta_cte = p_cta, imputa_stock = p_stock where id_comprobante = p_id;
  insert into regla_impacto_proveedor (id_proveedor, tipo_comprobante, afecta_cta_cte, afecta_stock, accion_cta_cte, accion_stock, actualizado_por, actualizado_at)
  values (c.id_proveedor, c.tipo_comprobante, p_cta, p_stock,
          case when p_cta is true then acc_cta else 'sin_accion' end,
          case when p_stock is true then case when acc_stk in ('suma','resta') then acc_stk else 'suma' end else 'sin_accion' end,
          p_usuario, now())
  on conflict (id_proveedor, tipo_comprobante) do update set
    afecta_cta_cte = excluded.afecta_cta_cte, afecta_stock = excluded.afecta_stock,
    accion_cta_cte = excluded.accion_cta_cte, accion_stock = excluded.accion_stock,
    actualizado_por = excluded.actualizado_por, actualizado_at = now();
  insert into regla_impacto_historial (id_proveedor, tipo_comprobante, antes_cta_cte, despues_cta_cte, antes_stock, despues_stock, usuario, motivo)
  values (c.id_proveedor, c.tipo_comprobante, ant_cc, p_cta, ant_st, p_stock, p_usuario, coalesce(p_motivo, 'corrección comprobante ' || p_id));

  return jsonb_build_object('estado','corregido','reversas_stock',cnt,'cta_cte',p_cta,'stock',p_stock,'signo_cta_cte', case when p_cta is true then sgn else null end);
end $function$;
