-- Corrección de impacto de comprobante: versión con trazas (reemplaza la función de 20261105 con CREATE OR REPLACE).
-- 20261105 ya está aplicada en la base live; por eso no se edita y el fix va en esta migración.
--
-- Problema que corrige:
--   * El POST de comprobantes aplicaba stock sin movimientos_stock y no grababa el movimiento de CC
--     (ni cta_cte_aplicada_at), así que la reversa encontraba nada y devolvía 'corregido' sin efecto.
--   * No había guard anti-duplicado al re-aplicar CC.
--   * No había aplicación de stock al volver a encender.
--
-- Reglas nuevas:
--   * Se netea por referencia en vez de contar filas:
--       - stock neto por producto = ENTRADA COMPRA - SALIDA REVERSA_COMPRA del comprobante (referencia_id = id);
--       - CC neta = DEBITO - CREDITO de movimientos con referencia_id = numero_comprobante o 'COMP_'||id.
--     Así on->off->on y off->on->off no duplican ni revierten dos veces.
--   * Reversa de CC: si hay signo_cta_cte guardado, se usa; si no (comprobante legado), se revierte el neto
--     realmente registrado (el signo sale del movimiento ya insertado: DEBITO -> +, CREDITO -> -).
--   * Aplicación de CC: si el neto ya es distinto de 0, no inserta; solo marca cta_cte_aplicada_at y signo.
--   * Aplicación de stock: inserta solo la diferencia entre lo pedido (ítems INGRESO vinculados) y lo neto ya aplicado.
--   * Sin trazas para revertir, o sin ítems para aplicar: RAISE EXCEPTION (la transacción se deshace; nada queda a medias).
--   * Devuelve conteos reales (aplicaciones_cta, reversas_cta, aplicaciones_stock, reversas_stock).
--
-- Comprobantes cargados antes de esta migración sin trazas de stock: no se pueden revertir y la función lo informa con error.

CREATE OR REPLACE FUNCTION public.corregir_impacto_comprobante(p_id integer, p_cta boolean, p_stock boolean, p_usuario text, p_motivo text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER AS $$
declare
  c comprobantes_compra%rowtype;
  sgn integer; prev numeric; nuevo numeric; monto numeric; net_cc numeric;
  ref text; ref_comp text; acc_cta text;
  m record; it record;
  cnt_apl_cc integer := 0; cnt_rev_cc integer := 0; cnt_apl_st integer := 0; cnt_rev_st integer := 0;
  delta numeric; st_res numeric; neto_prod numeric; hay_items integer; hay_trazas integer;
  ant_cc boolean; ant_st boolean;
begin
  select * into c from comprobantes_compra where id_comprobante = p_id for update;
  if not found then raise exception 'Comprobante inexistente'; end if;
  if c.imputa_cta_cte is not distinct from p_cta and c.imputa_stock is not distinct from p_stock then
    return jsonb_build_object('estado','sin_cambios');
  end if;
  ref := c.numero_comprobante;
  ref_comp := 'COMP_' || p_id;

  -- Signo de aplicación: sale de la acción registrada por proveedor + tipo.
  select accion_cta_cte into acc_cta from regla_impacto_proveedor where id_proveedor = c.id_proveedor and tipo_comprobante = c.tipo_comprobante;
  if p_cta is true and acc_cta not in ('suma','resta') then
    raise exception 'Sin acción de cuenta corriente para proveedor % tipo %', c.id_proveedor, c.tipo_comprobante;
  end if;
  sgn := case when acc_cta = 'resta' then -1 else 1 end;

  -- Neto de CC ya registrado para este comprobante (DEBITO suma, CREDITO resta; las reversas lo anulan).
  select coalesce(sum(case when tipo = 'DEBITO' then importe else -importe end), 0) into net_cc
    from movimientos_cuenta_proveedor
    where id_proveedor = c.id_proveedor and referencia_id in (ref, ref_comp);

  -- 1) Reversa de cuenta corriente si estaba aplicada (marca o movimiento localizable) y se quita.
  if c.imputa_cta_cte is true and p_cta is distinct from true and (c.cta_cte_aplicada_at is not null or net_cc <> 0) then
    if net_cc = 0 then
      raise exception 'no se puede revertir cuenta corriente: el comprobante figura aplicado pero no hay movimientos localizables';
    end if;
    -- Monto con signo: el guardado en el comprobante; si no existe (legado), el neto realmente registrado.
    monto := case when c.signo_cta_cte is not null then c.signo_cta_cte * c.total_comprobante else net_cc end;
    select coalesce(
      (select saldo_resultante from movimientos_cuenta_proveedor where id_proveedor = c.id_proveedor order by fecha_registro desc, id_movimiento_cc desc limit 1),
      (select saldo_deuda from cuentas_proveedor where id_proveedor = c.id_proveedor), 0) into prev;
    nuevo := prev - monto;
    insert into movimientos_cuenta_proveedor (id_proveedor, tipo, concepto, referencia_id, importe, saldo_resultante, usuario_responsable, fecha_operacion, fecha_registro, es_credito)
    values (c.id_proveedor, case when monto > 0 then 'CREDITO' else 'DEBITO' end, 'Corrección reversa ' || ref, ref, abs(monto), nuevo, p_usuario, current_date, now(), false);
    insert into cuentas_proveedor (id_proveedor, saldo_deuda, fecha_actualizacion) values (c.id_proveedor, nuevo, now())
      on conflict (id_proveedor) do update set saldo_deuda = excluded.saldo_deuda, fecha_actualizacion = now();
    update comprobantes_compra set cta_cte_aplicada_at = null, signo_cta_cte = null where id_comprobante = p_id;
    cnt_rev_cc := 1;
  end if;

  -- 2) Aplicación de cuenta corriente si se agrega. Sin duplicar: si el neto ya existe, solo se marca.
  if p_cta is true and c.imputa_cta_cte is distinct from true then
    if net_cc <> 0 then
      update comprobantes_compra set cta_cte_aplicada_at = now(), signo_cta_cte = case when net_cc > 0 then 1 else -1 end where id_comprobante = p_id;
    else
      select coalesce(
        (select saldo_resultante from movimientos_cuenta_proveedor where id_proveedor = c.id_proveedor order by fecha_registro desc, id_movimiento_cc desc limit 1),
        (select saldo_deuda from cuentas_proveedor where id_proveedor = c.id_proveedor), 0) into prev;
      nuevo := prev + sgn * c.total_comprobante;
      insert into movimientos_cuenta_proveedor (id_proveedor, tipo, concepto, referencia_id, importe, saldo_resultante, usuario_responsable, fecha_operacion, fecha_registro, es_credito)
      values (c.id_proveedor, case when sgn > 0 then 'DEBITO' else 'CREDITO' end, 'Corrección aplicada ' || ref, ref, c.total_comprobante, nuevo, p_usuario, current_date, now(), false);
      insert into cuentas_proveedor (id_proveedor, saldo_deuda, fecha_actualizacion) values (c.id_proveedor, nuevo, now())
        on conflict (id_proveedor) do update set saldo_deuda = excluded.saldo_deuda, fecha_actualizacion = now();
      update comprobantes_compra set cta_cte_aplicada_at = now(), signo_cta_cte = sgn where id_comprobante = p_id;
      cnt_apl_cc := 1;
    end if;
  end if;

  -- 3) Reversa de stock: revierte el neto por producto registrado por este comprobante.
  if c.imputa_stock is true and p_stock is distinct from true then
    select count(*) into hay_trazas from movimientos_stock where origen = 'COMPRA' and referencia_id = p_id::text;
    select count(*) into hay_items from items_compra where id_comprobante = p_id and id_producto is not null;
    if hay_trazas = 0 and hay_items > 0 then
      raise exception 'no se puede revertir stock: sin movimientos de stock registrados para este comprobante (cargado antes de la corrección)';
    end if;
    for m in
      select id_producto, sum(case when tipo_movimiento = 'ENTRADA' then cantidad else -cantidad end) as neto
        from movimientos_stock
       where origen in ('COMPRA','REVERSA_COMPRA') and referencia_id = p_id::text
       group by id_producto
      having sum(case when tipo_movimiento = 'ENTRADA' then cantidad else -cantidad end) <> 0
    loop
      update productos set stock_actual = stock_actual - m.neto where id_producto = m.id_producto returning stock_actual into st_res;
      insert into movimientos_stock (id_producto, tipo_movimiento, cantidad, stock_resultante, origen, referencia_id, usuario_responsable, fecha_registro)
      values (m.id_producto, case when m.neto > 0 then 'SALIDA' else 'ENTRADA' end, abs(m.neto), st_res, 'REVERSA_COMPRA', p_id::text, p_usuario, now());
      cnt_rev_st := cnt_rev_st + 1;
    end loop;
  end if;

  -- 4) Aplicación de stock al encender: solo la diferencia entre lo pedido (ítems INGRESO vinculados) y lo ya neto.
  if p_stock is true and c.imputa_stock is distinct from true then
    select count(*) into hay_items from items_compra where id_comprobante = p_id and accion = 'INGRESO' and id_producto is not null;
    if hay_items = 0 then
      raise exception 'no se puede aplicar stock: el comprobante no tiene ítems vinculados a productos';
    end if;
    for it in
      select id_producto, sum(cantidad) as pedido
        from items_compra
       where id_comprobante = p_id and accion = 'INGRESO' and id_producto is not null
       group by id_producto
    loop
      select coalesce(sum(case when tipo_movimiento = 'ENTRADA' then cantidad else -cantidad end), 0) into neto_prod
        from movimientos_stock
       where origen in ('COMPRA','REVERSA_COMPRA') and referencia_id = p_id::text and id_producto = it.id_producto;
      delta := it.pedido - neto_prod;
      if delta < 0 then
        raise exception 'no se puede aplicar stock: el producto % ya tiene más cantidad aplicada que los ítems del comprobante', it.id_producto;
      end if;
      if delta > 0 then
        update productos set stock_actual = stock_actual + delta where id_producto = it.id_producto returning stock_actual into st_res;
        insert into movimientos_stock (id_producto, tipo_movimiento, cantidad, stock_resultante, origen, referencia_id, usuario_responsable, fecha_registro)
        values (it.id_producto, 'ENTRADA', delta, st_res, 'COMPRA', p_id::text, p_usuario, now());
        cnt_apl_st := cnt_apl_st + 1;
      end if;
    end loop;
  end if;

  -- 5) Flags del comprobante, memoria proveedor+tipo (acciones intactas) e historial.
  select afecta_cta_cte, afecta_stock into ant_cc, ant_st from regla_impacto_proveedor where id_proveedor = c.id_proveedor and tipo_comprobante = c.tipo_comprobante;
  update comprobantes_compra set imputa_cta_cte = p_cta, imputa_stock = p_stock where id_comprobante = p_id;
  insert into regla_impacto_proveedor (id_proveedor, tipo_comprobante, afecta_cta_cte, afecta_stock, actualizado_por, actualizado_at)
  values (c.id_proveedor, c.tipo_comprobante, p_cta, p_stock, p_usuario, now())
  on conflict (id_proveedor, tipo_comprobante) do update set afecta_cta_cte = excluded.afecta_cta_cte, afecta_stock = excluded.afecta_stock, actualizado_por = excluded.actualizado_por, actualizado_at = now();
  insert into regla_impacto_historial (id_proveedor, tipo_comprobante, antes_cta_cte, despues_cta_cte, antes_stock, despues_stock, usuario, motivo)
  values (c.id_proveedor, c.tipo_comprobante, ant_cc, p_cta, ant_st, p_stock, p_usuario, coalesce(p_motivo, 'corrección comprobante ' || p_id));

  return jsonb_build_object(
    'estado','corregido',
    'aplicaciones_cta', cnt_apl_cc, 'reversas_cta', cnt_rev_cc,
    'aplicaciones_stock', cnt_apl_st, 'reversas_stock', cnt_rev_st,
    'cta_cte', p_cta, 'stock', p_stock,
    'signo_cta_cte', (select signo_cta_cte from comprobantes_compra where id_comprobante = p_id)
  );
end $$;
