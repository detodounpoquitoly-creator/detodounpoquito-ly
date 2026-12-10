-- 20261210_corregir_efectos_libre.sql
-- Reemplaza a 20261209_corregir_efectos_completo.sql (misma lógica, dos cambios):
--   1) Los efectos se eligen LIBREMENTE por comprobante: nuevos parámetros p_cta_accion y
--      p_stock_accion ('suma' | 'resta' | 'sin_accion'). La regla del proveedor + tipo es solo
--      el valor sugerido en la pantalla; manda lo elegido para ESTE comprobante, y la elección
--      queda guardada en efecto_cta_cte / efecto_stock. La corrección sigue sin pisar la regla.
--   2) Sin regla para el proveedor + tipo ya NO bloquea: si no viene acción elegida, el signo
--      sale de signo_cta_cte_efectivo y, si tampoco hay, del tipo (comprobante suma; nota de
--      crédito o recibo resta) — el mismo criterio con el que la pantalla aprueba.
-- Caso 849 (COMPROBANTE_X sin regla): antes el botón quedaba bloqueado; ahora imputa por tipo.
--
-- La firma anterior (7 argumentos) se borra para que PostgREST no quede con dos candidatas
-- ("Could not choose the best candidate function"). Se puede correr más de una vez.

drop function if exists public.corregir_impacto_comprobante(integer, boolean, boolean, text, text, boolean, boolean);

create or replace function public.corregir_impacto_comprobante(
  p_id integer,
  p_cta boolean,
  p_stock boolean,
  p_usuario text,
  p_motivo text default null::text,
  p_costo boolean default null::boolean,
  p_pisa_regla boolean default false,
  p_cta_accion text default null::text,
  p_stock_accion text default null::text
)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public', 'extensions', 'pg_temp'
as $function$
declare
  c comprobantes_compra%rowtype;
  r record;
  v_user text;
  ref text;
  acc_cta text; acc_stk text; acc_cto text;
  ant_cc boolean; ant_st boolean;
  sgn smallint;
  prev numeric; nuevo numeric; st_res numeric;
  v_costo boolean; v_costo_real boolean;
  v_cc_neto numeric;
  v_stk text;
  v_neto numeric; v_falta numeric; v_total_neto numeric := 0;
  v_marca text; v_delta numeric;
  v_st_n int := 0; v_st_ya int := 0; v_st_rev int := 0;
  v_cc_n int := 0; v_cc_rev int := 0;
  v_co_n int := 0; v_co_r int := 0; v_co_omit int := 0;
  v_aud text;
begin
  if not public.es_admin() then raise exception 'No autorizado'; end if;

  select * into c from comprobantes_compra where id_comprobante = p_id for update;
  if not found then raise exception 'Comprobante inexistente'; end if;
  if c.estado <> 'APROBADO' then
    raise exception 'Solo se corrigen los efectos de un comprobante APROBADO (estado actual: %)', c.estado;
  end if;

  v_user := coalesce(nullif(trim(coalesce(p_usuario, '')), ''), 'admin');
  ref := coalesce(c.numero_comprobante, p_id::text);
  v_costo := coalesce(p_costo, c.imputa_costo, false);

  -- Acción elegida por comprobante (libre): tiene que venir coherente con el booleano.
  if p_cta_accion is not null and p_cta_accion not in ('suma', 'resta', 'sin_accion') then
    raise exception 'Acción de cuenta corriente inválida: %', p_cta_accion;
  end if;
  if p_stock_accion is not null and p_stock_accion not in ('suma', 'resta', 'sin_accion') then
    raise exception 'Acción de stock inválida: %', p_stock_accion;
  end if;
  if p_cta_accion is not null
     and ((p_cta_accion = 'sin_accion' and p_cta is true)
       or (p_cta_accion <> 'sin_accion' and p_cta is not true)) then
    raise exception 'La acción de cuenta corriente no coincide con la tilde (sin_accion = destildada)';
  end if;
  if p_stock_accion is not null
     and ((p_stock_accion = 'sin_accion' and p_stock is true)
       or (p_stock_accion <> 'sin_accion' and p_stock is not true)) then
    raise exception 'La acción de stock no coincide con la tilde (sin_accion = destildada)';
  end if;

  -- Regla del proveedor + tipo (solo como referencia y para p_pisa_regla).
  select accion_cta_cte, accion_stock, accion_costo into acc_cta, acc_stk, acc_cto
    from regla_impacto_proveedor
   where id_proveedor = c.id_proveedor and tipo_comprobante = c.tipo_comprobante;
  ant_cc := coalesce(acc_cta <> 'sin_accion', false);
  ant_st := coalesce(acc_stk <> 'sin_accion', false);

  -- Dirección del stock: la elegida por comprobante; si no vino, la de la regla; y si no hay, la del tipo.
  v_stk := case
             when p_stock_accion in ('suma', 'resta') then p_stock_accion
             when acc_stk in ('suma', 'resta') then acc_stk
             when c.tipo_comprobante ~* 'NOTA_CREDITO|RECIBO' then 'resta'
             else 'suma'
           end;

  -- -------------------------------------------------------------------------------------------
  -- Realidad de hoy (el neto manda; los flags pueden ser efectos parciales)
  -- -------------------------------------------------------------------------------------------
  -- Cuenta: DEBITO suma deuda; CREDITO y PAGO restan (misma convención que aplicar_cta_cte).
  select coalesce(sum(case when tipo = 'DEBITO' then importe else -importe end), 0)
    into v_cc_neto
    from movimientos_cuenta_proveedor
   where id_proveedor = c.id_proveedor and referencia_id = c.numero_comprobante;

  -- Stock: neto por comprobante (marcas por ítem/producto + las reversas de correcciones anteriores).
  select coalesce(sum(case when tipo_movimiento = 'ENTRADA' then cantidad else -cantidad end), 0)
    into v_total_neto
    from movimientos_stock
   where (origen in ('COMPRA', 'REVERSA_COMPRA') and referencia_id = p_id::text)
      or referencia_id like 'comprobante:' || p_id::text || ':item:%'
      or referencia_id like 'comprobante:' || p_id::text || ':prod:%';

  v_costo_real := coalesce((c.confirmacion_costos ->> 'aplicado')::boolean, false);

  -- -------------------------------------------------------------------------------------------
  -- Requisitos
  -- -------------------------------------------------------------------------------------------
  if p_cta is true and v_cc_neto = 0 then
    -- Signo: la acción elegida por comprobante manda; si no vino, regla/override; si no hay, el tipo. Nunca bloquea.
    sgn := case p_cta_accion when 'suma' then 1 when 'resta' then -1 else null end;
    if sgn is null then
      sgn := nullif(public.signo_cta_cte_efectivo(c.efecto_cta_cte, c.id_proveedor, c.tipo_comprobante), 0);
    end if;
    if sgn is null then
      sgn := case when c.tipo_comprobante ~* 'NOTA_CREDITO|RECIBO' then -1 else 1 end;
    end if;
    if not (coalesce(c.total_comprobante, 0) > 0) then
      raise exception 'El comprobante no tiene total: no se puede imputar a la cuenta corriente';
    end if;
  end if;

  if p_stock is true and v_total_neto = 0
     and exists (
       select 1 from items_compra
        where id_comprobante = p_id and id_producto is null
          and coalesce(estado_coincidencia, '') not in ('CREAR_NUEVO', 'IGNORAR', 'DESCARTADO')) then
    raise exception 'Para mover stock, todos los renglones del comprobante tienen que estar vinculados a un producto';
  end if;

  -- -------------------------------------------------------------------------------------------
  -- 1) Cuenta corriente: aplicar el neto que falta o devolver el que está aplicado
  -- -------------------------------------------------------------------------------------------
  if p_cta is true and v_cc_neto = 0 then
    sgn := case p_cta_accion when 'suma' then 1 when 'resta' then -1 else null end;
    if sgn is null then
      sgn := nullif(public.signo_cta_cte_efectivo(c.efecto_cta_cte, c.id_proveedor, c.tipo_comprobante), 0);
    end if;
    if sgn is null then
      sgn := case when c.tipo_comprobante ~* 'NOTA_CREDITO|RECIBO' then -1 else 1 end;
    end if;
    select coalesce(
             (select saldo_deuda from cuentas_proveedor where id_proveedor = c.id_proveedor),
             (select saldo_resultante from movimientos_cuenta_proveedor
               where id_proveedor = c.id_proveedor
               order by fecha_registro desc nulls last, id_movimiento_cc desc limit 1), 0) into prev;
    nuevo := prev + sgn * c.total_comprobante;
    insert into movimientos_cuenta_proveedor
      (id_proveedor, tipo, concepto, referencia_id, importe, saldo_resultante, usuario_responsable,
       fecha_operacion, fecha_registro, es_credito)
    values
      (c.id_proveedor,
       case when sgn > 0 then 'DEBITO'
            when c.tipo_comprobante in ('TRANSFERENCIA', 'PAGO') or c.tipo_comprobante like 'RECIBO%' then 'PAGO'
            else 'CREDITO' end,
       'Corrección comprobante ' || ref, c.numero_comprobante, c.total_comprobante, nuevo, v_user,
       current_date, now(), false);
    insert into cuentas_proveedor (id_proveedor, saldo_deuda, fecha_actualizacion)
    values (c.id_proveedor, nuevo, now())
      on conflict (id_proveedor) do update set saldo_deuda = excluded.saldo_deuda, fecha_actualizacion = now();
    update comprobantes_compra set cta_cte_aplicada_at = now(), signo_cta_cte = sgn where id_comprobante = p_id;
    v_cc_n := 1;

  elsif p_cta is not true and v_cc_neto <> 0 then
    select coalesce(
             (select saldo_deuda from cuentas_proveedor where id_proveedor = c.id_proveedor),
             (select saldo_resultante from movimientos_cuenta_proveedor
               where id_proveedor = c.id_proveedor
               order by fecha_registro desc nulls last, id_movimiento_cc desc limit 1), 0) into prev;
    nuevo := prev - v_cc_neto;
    insert into movimientos_cuenta_proveedor
      (id_proveedor, tipo, concepto, referencia_id, importe, saldo_resultante, usuario_responsable,
       fecha_operacion, fecha_registro, es_credito)
    values
      (c.id_proveedor,
       case when v_cc_neto > 0 then 'CREDITO' else 'DEBITO' end,
       'Corrección reversa ' || ref, c.numero_comprobante, abs(v_cc_neto), nuevo, v_user,
       current_date, now(), false);
    insert into cuentas_proveedor (id_proveedor, saldo_deuda, fecha_actualizacion)
    values (c.id_proveedor, nuevo, now())
      on conflict (id_proveedor) do update set saldo_deuda = excluded.saldo_deuda, fecha_actualizacion = now();
    update comprobantes_compra set cta_cte_aplicada_at = null, signo_cta_cte = null where id_comprobante = p_id;
    v_cc_rev := 1;
  end if;

  -- -------------------------------------------------------------------------------------------
  -- 2) Stock: devolver el neto aplicado o sumar lo que nunca se aplicó
  -- -------------------------------------------------------------------------------------------
  if p_stock is not true then
    for r in
      select id_producto,
             sum(case when tipo_movimiento = 'ENTRADA' then cantidad else -cantidad end) as neto
        from movimientos_stock
       where (origen in ('COMPRA', 'REVERSA_COMPRA') and referencia_id = p_id::text)
          or referencia_id like 'comprobante:' || p_id::text || ':item:%'
          or referencia_id like 'comprobante:' || p_id::text || ':prod:%'
       group by id_producto
      having sum(case when tipo_movimiento = 'ENTRADA' then cantidad else -cantidad end) <> 0
    loop
      v_delta := -r.neto;
      update productos
         set stock_actual = coalesce(stock_actual, 0) + v_delta, fecha_actualizacion = now()
       where id_producto = r.id_producto
       returning stock_actual into st_res;
      insert into movimientos_stock
        (id_producto, tipo_movimiento, cantidad, stock_resultante, origen, referencia_id, usuario_responsable, fecha_registro)
      values
        (r.id_producto, case when v_delta < 0 then 'SALIDA' else 'ENTRADA' end, abs(v_delta), st_res,
         'REVERSA_COMPRA', p_id::text, v_user, now());
      v_st_rev := v_st_rev + 1;
    end loop;
    -- Pendientes sin confirmar de este comprobante: se quitan, no se aplican.
    -- Solo si había algo aplicado/pendiente: corregir otro efecto no borra filas ajenas a la corrección.
    if v_total_neto <> 0 or c.imputa_stock is true then
      delete from ingresos_sin_confirmar
       where nota like 'comprobante:' || p_id::text || ':item:%'
          or nota like 'comprobante:' || p_id::text || ':prod:%';
    end if;

  else
    for r in
      select i.id_producto,
             sum(i.cantidad * coalesce(nullif(i.factor_unidad, 0), 1)) as cant
        from items_compra i
       where i.id_comprobante = p_id and i.id_producto is not null and i.cantidad > 0
         and coalesce(i.estado_coincidencia, '') not in ('IGNORAR', 'DESCARTADO')
       group by i.id_producto
       order by i.id_producto
    loop
      select coalesce(sum(case when tipo_movimiento = 'ENTRADA' then cantidad else -cantidad end), 0)
        into v_neto
        from movimientos_stock
       where id_producto = r.id_producto
         and ((origen in ('COMPRA', 'REVERSA_COMPRA') and referencia_id = p_id::text)
           or referencia_id like 'comprobante:' || p_id::text || ':item:%'
           or referencia_id like 'comprobante:' || p_id::text || ':prod:%');

      v_marca := 'comprobante:' || p_id::text || ':prod:' || r.id_producto;

      if v_stk = 'suma' then
        v_falta := r.cant - greatest(coalesce(v_neto, 0), 0);
        if v_falta > 0.0001 then
          if exists (select 1 from ingresos_sin_confirmar where nota = v_marca) then
            v_st_ya := v_st_ya + 1;
          else
            perform ingresar_mercaderia(r.id_producto, v_falta, v_marca);
            v_st_n := v_st_n + 1;
          end if;
        else
          v_st_ya := v_st_ya + 1;
        end if;
      else
        v_falta := r.cant - greatest(-coalesce(v_neto, 0), 0);
        if v_falta > 0.0001 then
          select stock_actual into st_res from productos where id_producto = r.id_producto for update;
          nuevo := coalesce(st_res, 0) - v_falta;
          update productos set stock_actual = nuevo, fecha_actualizacion = now() where id_producto = r.id_producto;
          insert into movimientos_stock
            (id_producto, tipo_movimiento, cantidad, stock_resultante, origen, referencia_id, usuario_responsable)
          values (r.id_producto, 'SALIDA', v_falta, nuevo, 'INGRESO', v_marca, v_user);
          v_st_n := v_st_n + 1;
        else
          v_st_ya := v_st_ya + 1;
        end if;
      end if;
    end loop;
  end if;

  -- -------------------------------------------------------------------------------------------
  -- 3) Costo: aplicar el X de este comprobante o devolver el costo anterior
  -- -------------------------------------------------------------------------------------------
  if v_costo is true and c.tipo_comprobante !~~* 'NOTA_%' and not v_costo_real then
    for r in
      select distinct on (i.id_producto) i.id_producto,
             round(i.precio_unitario / coalesce(nullif(i.factor_unidad, 0), 1), 2) as x_bruto,
             -- D-01: el impreso. Con D-02/D-03, el impreso manda; sin ellos, si no hay Dto se deriva del importe.
             case when coalesce(i.descuento_02_pct, 0) > 0 or coalesce(i.descuento_03_pct, 0) > 0
                  then coalesce(i.descuento_pct, 0)
                  else round((1 - i.importe_total / nullif(i.precio_unitario * i.cantidad, 0)) * 100, 2) end as d_pct,
             coalesce(i.descuento_02_pct, 0) as d2_pct,
             coalesce(i.descuento_03_pct, 0) as d3_pct
        from items_compra i
       where i.id_comprobante = p_id and i.id_producto is not null and i.cantidad > 0
         and i.importe_total > 0 and i.precio_unitario > 0 and i.importe_total / i.cantidad >= 5
         and coalesce(i.estado_coincidencia, '') not in ('IGNORAR', 'DESCARTADO')
       order by i.id_producto, i.id_item desc
    loop
      select nullif(costo_base, 0) into prev from productos where id_producto = r.id_producto;
      if prev is distinct from r.x_bruto then
        update productos
           set costo_base = r.x_bruto,
               descuento_pct    = case when coalesce(r.d_pct, 0)  > 0 and r.d_pct  <= 40 then r.d_pct  else descuento_pct end,
               descuento_02_pct = case when coalesce(r.d2_pct, 0) > 0 and r.d2_pct <= 40 then r.d2_pct else 0 end,
               descuento_03_pct = case when coalesce(r.d3_pct, 0) > 0 and r.d3_pct <= 40 then r.d3_pct else 0 end
         where id_producto = r.id_producto;
        perform recalcular_producto(r.id_producto);
        insert into historial_costos (id_producto, costo_anterior, costo_nuevo, origen_cambio, usuario_responsable)
        values (r.id_producto, coalesce(prev, 0), r.x_bruto, 'COMPRA ' || ref, v_user);
        v_co_n := v_co_n + 1;
      end if;
    end loop;
    update comprobantes_compra
       set confirmacion_costos = jsonb_build_object('aplicado', true, 'fecha', now(), 'usuario', v_user,
                                                    'productos', v_co_n, 'correccion', true)
     where id_comprobante = p_id;

  elsif v_costo is not true and v_costo_real then
    -- Reversa del costo: vuelve al anterior del historial SOLO si el costo actual sigue siendo el
    -- que puso este comprobante (si otro lo cambió después, no se pisa: se omite).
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
        values (r.id_producto, r.costo_nuevo, r.costo_anterior, 'REVERSA COMPRA ' || ref, v_user);
        v_co_r := v_co_r + 1;
      else
        v_co_omit := v_co_omit + 1;
      end if;
    end loop;
    update comprobantes_compra set confirmacion_costos = null where id_comprobante = p_id;
  end if;

  -- -------------------------------------------------------------------------------------------
  -- 4) Flags del comprobante (lo que quedó aplicado de verdad)
  -- -------------------------------------------------------------------------------------------
  update comprobantes_compra
     set imputa_cta_cte = p_cta,
         imputa_stock   = p_stock,
         imputa_costo   = v_costo,
         efecto_cta_cte = coalesce(p_cta_accion, efecto_cta_cte),
         efecto_stock   = coalesce(p_stock_accion, efecto_stock),
         fecha_modificacion = now(),
         usuario_modificacion = v_user
   where id_comprobante = p_id;

  -- -------------------------------------------------------------------------------------------
  -- 5) Regla del proveedor + tipo: SOLO si se pide explícitamente (p_pisa_regla = true)
  -- -------------------------------------------------------------------------------------------
  if p_pisa_regla then
    insert into regla_impacto_proveedor
      (id_proveedor, tipo_comprobante, accion_cta_cte, accion_stock, accion_costo, actualizado_por, actualizado_at)
    values (c.id_proveedor, c.tipo_comprobante,
            case when p_cta then case when acc_cta in ('suma', 'resta') then acc_cta else 'suma' end else 'sin_accion' end,
            case when p_stock then case when acc_stk in ('suma', 'resta') then acc_stk else 'suma' end else 'sin_accion' end,
            case when v_costo then 'suma' else 'sin_accion' end,
            v_user, now())
    on conflict (id_proveedor, tipo_comprobante) do update set
      accion_cta_cte = excluded.accion_cta_cte,
      accion_stock = excluded.accion_stock,
      accion_costo = excluded.accion_costo,
      actualizado_por = excluded.actualizado_por,
      actualizado_at = now();
    insert into regla_impacto_historial
      (id_proveedor, tipo_comprobante, antes_cta_cte, despues_cta_cte, antes_stock, despues_stock, usuario, motivo)
    values (c.id_proveedor, c.tipo_comprobante, ant_cc, p_cta, ant_st, p_stock, v_user,
            coalesce(p_motivo, 'corrección comprobante ' || p_id));
  end if;

  -- -------------------------------------------------------------------------------------------
  -- 6) Auditoría
  -- -------------------------------------------------------------------------------------------
  v_aud := format('Corrección de efectos (id %s): cuenta %s (aplicada %s/revertida %s), stock %s (sumado %s/revertido %s/ya %s), costo %s (aplicados %s/revertidos %s/omitidos %s)',
                  p_id,
                  case when p_cta then 'SÍ' else 'NO' end, v_cc_n, v_cc_rev,
                  case when p_stock then 'SÍ' else 'NO' end, v_st_n, v_st_rev, v_st_ya,
                  case when v_costo then 'SÍ' else 'NO' end, v_co_n, v_co_r, v_co_omit);
  insert into auditoria (modulo, accion, descripcion, usuario_responsable, datos_anteriores, datos_nuevos)
  values ('COMPRAS', 'CORREGIR_EFECTOS', left(v_aud, 400), v_user,
          jsonb_build_object('estado', c.estado, 'imputa_cta_cte', c.imputa_cta_cte,
                             'imputa_stock', c.imputa_stock, 'imputa_costo', c.imputa_costo,
                             'cuenta_neta', v_cc_neto, 'stock_neto', v_total_neto,
                             'costo_aplicado', v_costo_real),
          jsonb_build_object('imputa_cta_cte', p_cta, 'imputa_stock', p_stock, 'imputa_costo', v_costo,
                             'motivo', p_motivo, 'pisa_regla', p_pisa_regla,
                             'cta_accion', p_cta_accion, 'stock_accion', p_stock_accion,
                             'cuenta_aplicada', v_cc_n, 'cuenta_revertida', v_cc_rev,
                             'stock_aplicados', v_st_n, 'stock_revertidos', v_st_rev, 'stock_ya', v_st_ya,
                             'costos_aplicados', v_co_n, 'costos_revertidos', v_co_r, 'costos_omitidos', v_co_omit));

  return jsonb_build_object(
    'estado', 'corregido',
    'sin_cambios', (v_cc_n = 0 and v_cc_rev = 0 and v_st_n = 0 and v_st_rev = 0
                    and v_co_n = 0 and v_co_r = 0),
    'cta_cte', p_cta, 'stock', p_stock, 'costo', v_costo,
    'cta_accion', p_cta_accion, 'stock_accion', p_stock_accion,
    'cuenta_aplicada', v_cc_n, 'cuenta_revertida', v_cc_rev, 'cuenta_antes', v_cc_neto,
    'stock_aplicados', v_st_n, 'stock_ya_estaban', v_st_ya, 'stock_revertidos', v_st_rev,
    'costos_aplicados', v_co_n, 'costos_revertidos', v_co_r, 'costos_omitidos', v_co_omit,
    'pisa_regla', p_pisa_regla);
end $function$;

revoke all on function public.corregir_impacto_comprobante(integer, boolean, boolean, text, text, boolean, boolean, text, text) from public, anon;
grant execute on function public.corregir_impacto_comprobante(integer, boolean, boolean, text, text, boolean, boolean, text, text) to authenticated, service_role;

notify pgrst, 'reload schema';

-- Control (solo lectura, correr después):
-- select p.proname, pg_get_function_identity_arguments(p.oid) as args
--   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
--  where n.nspname = 'public' and p.proname = 'corregir_impacto_comprobante';
-- Esperado: una sola fila, 9 argumentos (..., p_pisa_regla boolean, p_cta_accion text, p_stock_accion text).
