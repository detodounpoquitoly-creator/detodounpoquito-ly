-- Comprobantes: editar en cualquier estado y borrar con reversa de deuda y stock.
-- Probada sólo en un Postgres local con andamiaje (supabase/pruebas/comprobante-editar-borrar), no en Supabase.
-- Aplicar en el SQL editor de Supabase (proyecto dtup-petshop).
--
-- 1) comprobantes_compra.descuento: descuento total escrito a mano (null = se muestra la suma de renglones).
-- 2) editar_comprobante_aprobado: guarda cabecera + renglones de un comprobante APROBADO (o con cuenta corriente
--    aplicada) en UNA transacción, ajustando deuda (cuentas_proveedor.saldo_deuda), su movimiento y el stock.
--    La llama la ruta /editar con la sesión del admin: valida es_admin() y sólo se otorga a authenticated.
-- 3) borrar_comprobante: ahora revierte el stock con movimientos trazables en vez de negarse.
--    borrar_comprobante_previa: mismo cálculo, sin escribir, para la confirmación.
--    Las llama la ruta DELETE con la clave de servicio (la ruta valida administrador): sólo service_role.
-- La deuda se ajusta SIEMPRE sumando/restando sobre saldo_deuda; saldo_resultante nunca se usa para calcularla
-- (sólo se corre en las filas posteriores, como ya hacía borrar_comprobante).
-- No modifica datos existentes ni cambia costos de productos.

alter table public.comprobantes_compra add column if not exists descuento numeric;
comment on column public.comprobantes_compra.descuento is
  'Descuento total del comprobante escrito a mano. En el cuadre sólo se resta lo que excede a los descuentos de los renglones. Null = sin descuento general.';

-- ---------------------------------------------------------------------------
-- Auxiliar: movimientos de cuenta corriente con el número de un comprobante.
--   propio: lo generó el comprobante (se ajusta o se borra con él).
--   pago:   pago o nota cargada a mano que cita el número (no se toca).
--   dudoso: no se puede saber (anulado, en revisión, reversa manual...): se bloquea.
-- ---------------------------------------------------------------------------
create or replace function public.comprobante_movimientos_cc(p_id_proveedor integer, p_numero text)
 returns table (id_movimiento_cc integer, clase text, efecto numeric)
 language sql
 stable
 set search_path to 'public'
as $function$
  select m.id_movimiento_cc,
         case
           when exists (select 1 from pagos_proveedor pp where pp.id_movimiento_cc = m.id_movimiento_cc)
             or m.concepto ilike 'Pago via%' or m.concepto ilike 'Pago Ft%'
             or m.concepto ilike 'NOTA CREDITO%' or m.concepto ilike 'NOTA DEBITO%' then 'pago'
           when m.tipo in ('DEBITO', 'CREDITO', 'PAGO')
             and m.concepto ~* '^(Comprobante|Factura|Presupuesto|Remito|Nota de cr(é|e)dito|Nota de d(é|e)bito|Transferencias?|Correcci(ó|o)n (aplicada|reversa)|Ajuste comprobante) ' then 'propio'
           else 'dudoso'
         end,
         case when m.tipo = 'DEBITO' then m.importe else -m.importe end
    from movimientos_cuenta_proveedor m
   where m.id_proveedor = p_id_proveedor and m.referencia_id = p_numero
$function$;

-- ---------------------------------------------------------------------------
-- Auxiliar: stock que un comprobante tiene hoy ingresado (neto) o en espera, por producto.
-- Cubre las marcas comprobante:<id>:item:<id>, las filas viejas con origen COMPRA / REVERSA_COMPRA y
-- referencia_id = id, y ingresos_sin_confirmar con nota = marca. (Otros orígenes usan el mismo número
-- como referencia, p. ej. pedidos web: por eso se filtra por origen.)
-- ---------------------------------------------------------------------------
create or replace function public.comprobante_stock(p_id integer)
 returns table (id_producto integer, neto numeric, pendiente numeric, filas_pendientes integer, viejo boolean, contado_despues boolean)
 language sql
 stable
 set search_path to 'public'
as $function$
  with mov as (
    select s.id_producto,
           sum(case when s.tipo_movimiento = 'ENTRADA' then s.cantidad else -s.cantidad end) as neto,
           bool_or(s.origen in ('COMPRA', 'REVERSA_COMPRA') and s.referencia_id = p_id::text) as viejo,
           min(s.id_movimiento) as primero,
           min(s.fecha_registro) as desde
      from movimientos_stock s
     where (s.origen in ('COMPRA', 'REVERSA_COMPRA') and s.referencia_id = p_id::text)
        or s.referencia_id like 'comprobante:' || p_id::text || ':item:%'
     group by s.id_producto
  ), esp as (
    select i.id_producto, sum(i.cantidad) as pendiente, count(*)::integer as filas
      from ingresos_sin_confirmar i
     where i.nota like 'comprobante:' || p_id::text || ':item:%'
     group by i.id_producto
  )
  select coalesce(mov.id_producto, esp.id_producto),
         coalesce(mov.neto, 0), coalesce(esp.pendiente, 0), coalesce(esp.filas, 0), coalesce(mov.viejo, false),
         mov.primero is not null and (
           exists (select 1 from movimientos_stock k
                    where k.id_producto = mov.id_producto and k.origen = 'CONTEO_REAL' and k.id_movimiento > mov.primero)
           or exists (select 1 from productos p
                       where p.id_producto = mov.id_producto and p.stock_confirmado_at > (mov.desde at time zone 'UTC')))
    from mov full join esp on esp.id_producto = mov.id_producto
$function$;

revoke execute on function public.comprobante_movimientos_cc(integer, text) from public, anon, authenticated;
revoke execute on function public.comprobante_stock(integer) from public, anon, authenticated;
grant execute on function public.comprobante_movimientos_cc(integer, text) to service_role;
grant execute on function public.comprobante_stock(integer) to service_role;

-- ---------------------------------------------------------------------------
-- Editar un comprobante aprobado.
-- p_cab: sólo las claves que se quieren cambiar. p_items: [{id_item, cantidad, precio_unitario, descuento_pct,
-- importe_total, iva_pct, perc_iibb, perc_iva, descripcion_original?, factor_unidad?, id_producto?}]
-- No cambia los efectos (imputa_*) ni costos de productos.
-- ---------------------------------------------------------------------------
create or replace function public.editar_comprobante_aprobado(p_id integer, p_cab jsonb, p_items jsonb default '[]'::jsonb)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  c comprobantes_compra%rowtype; n comprobantes_compra%rowtype; i items_compra%rowtype; ni items_compra%rowtype;
  m movimientos_cuenta_proveedor%rowtype; prod productos%rowtype; st record;
  j jsonb; v_user text; v_marca text;
  v_propios int; v_dudosos int; v_mov int; v_ef numeric; v_signo int; v_ef_nuevo numeric; v_saldo numeric;
  v_tipo_mov text; v_concepto text;
  v_old_u numeric; v_new_u numeric; v_marca_neto numeric; v_marca_pend numeric; v_delta numeric; v_stock numeric;
  v_sobreventa boolean;
  v_deuda jsonb := '[]'::jsonb; v_stk jsonb := '[]'::jsonb; v_antes jsonb := '[]'::jsonb; v_despues jsonb := '[]'::jsonb;
begin
  if not public.es_admin() then raise exception 'No autorizado'; end if;
  select coalesce(nombre, auth.uid()::text) into v_user from perfiles where id = auth.uid();
  v_user := left(coalesce(v_user, 'admin'), 150);

  select * into c from comprobantes_compra where id_comprobante = p_id for update;
  if not found then raise exception 'Comprobante inexistente'; end if;
  if c.estado <> 'APROBADO' and c.cta_cte_aplicada_at is null then
    raise exception 'El comprobante no está aprobado: guardalo de la forma normal';
  end if;

  -- Cabecera nueva = la actual pisada con las claves recibidas (lista cerrada de columnas editables).
  n := jsonb_populate_record(c, coalesce((
    select jsonb_object_agg(key, value) from jsonb_each(coalesce(p_cab, '{}'::jsonb))
     where key in ('id_proveedor','tipo_comprobante','numero_comprobante','fecha_comprobante','subtotal','total_iva',
                   'total_percepciones','perc_iibb','perc_iva','retenciones','total_comprobante','nota_revision','descuento')
  ), '{}'::jsonb));
  if n.descuento < 0 then raise exception 'El descuento no puede ser negativo'; end if;

  -- Deuda: sólo si cambia algo que la afecta y la cuenta corriente ya está aplicada.
  if c.cta_cte_aplicada_at is not null
     and (n.total_comprobante is distinct from c.total_comprobante or n.id_proveedor is distinct from c.id_proveedor
          or n.tipo_comprobante is distinct from c.tipo_comprobante or n.numero_comprobante is distinct from c.numero_comprobante) then
    if n.total_comprobante <= 0 then
      raise exception 'El total tiene que ser mayor a cero porque ya está en la cuenta corriente. Si no corresponde, borrá el comprobante.';
    end if;
    if exists (select 1 from comprobantes_compra o where o.id_comprobante <> p_id
                and ((o.id_proveedor = c.id_proveedor and o.numero_comprobante = c.numero_comprobante)
                  or (o.id_proveedor = n.id_proveedor and o.numero_comprobante = n.numero_comprobante))) then
      raise exception 'Hay otro comprobante del mismo proveedor con ese número: no se puede saber qué movimiento de cuenta corriente ajustar.';
    end if;
    select count(*) filter (where t.clase = 'propio'), count(*) filter (where t.clase = 'dudoso'),
           min(t.id_movimiento_cc) filter (where t.clase = 'propio'), min(t.efecto) filter (where t.clase = 'propio')
      into v_propios, v_dudosos, v_mov, v_ef
      from comprobante_movimientos_cc(c.id_proveedor, c.numero_comprobante) t;
    if v_propios <> 1 or v_dudosos > 0 then
      raise exception 'No se puede ajustar la deuda solo: la cuenta corriente tiene % movimiento(s) de este comprobante y % dudoso(s). Total, proveedor, tipo y número quedan bloqueados; el resto se puede editar.', v_propios, v_dudosos;
    end if;
    if abs(abs(v_ef) - c.total_comprobante) > 0.01 then
      raise exception 'El movimiento de cuenta corriente ($%) no coincide con el total del comprobante ($%): revisalo en la cuenta del proveedor antes de cambiar total, proveedor, tipo o número.', abs(v_ef), c.total_comprobante;
    end if;
    if (n.id_proveedor is distinct from c.id_proveedor or n.numero_comprobante is distinct from c.numero_comprobante)
       and exists (select 1 from comprobante_movimientos_cc(n.id_proveedor, n.numero_comprobante) t
                    where t.clase <> 'pago' and t.id_movimiento_cc <> v_mov) then
      raise exception 'Ese proveedor ya tiene un movimiento de cuenta corriente con el número %.', n.numero_comprobante;
    end if;

    select * into m from movimientos_cuenta_proveedor where id_movimiento_cc = v_mov for update;
    if n.id_proveedor is distinct from c.id_proveedor or n.tipo_comprobante is distinct from c.tipo_comprobante then
      v_signo := public.signo_cta_cte_comprobante(n.id_proveedor, n.tipo_comprobante);
      if coalesce(v_signo, 0) = 0 then
        raise exception 'El tipo % no tiene acción de cuenta corriente para ese proveedor: no se puede pasar un comprobante que ya está en la cuenta.', n.tipo_comprobante;
      end if;
      v_tipo_mov := case when v_signo > 0 then 'DEBITO'
                         when n.tipo_comprobante in ('TRANSFERENCIA','PAGO') or n.tipo_comprobante like 'RECIBO%' then 'PAGO'
                         else 'CREDITO' end;
      v_concepto := case v_tipo_mov when 'PAGO' then 'Transferencias ' when 'CREDITO' then 'Nota de crédito ' else 'Comprobante ' end || n.numero_comprobante;
    else
      v_signo := case when m.tipo = 'DEBITO' then 1 else -1 end;
      v_tipo_mov := m.tipo;
      v_concepto := replace(m.concepto, c.numero_comprobante, n.numero_comprobante);
    end if;
    v_ef_nuevo := v_signo * n.total_comprobante;

    -- Resta el efecto anterior en el proveedor anterior y suma el nuevo en el proveedor nuevo (relativo).
    insert into cuentas_proveedor (id_proveedor, saldo_deuda) values (c.id_proveedor, 0), (n.id_proveedor, 0)
      on conflict (id_proveedor) do nothing;
    update cuentas_proveedor set saldo_deuda = saldo_deuda - v_ef, fecha_actualizacion = now() where id_proveedor = c.id_proveedor;
    update cuentas_proveedor set saldo_deuda = saldo_deuda + v_ef_nuevo, fecha_actualizacion = now()
     where id_proveedor = n.id_proveedor returning saldo_deuda into v_saldo;

    if n.id_proveedor is distinct from c.id_proveedor then
      update movimientos_cuenta_proveedor set saldo_resultante = saldo_resultante - v_ef
       where id_proveedor = c.id_proveedor and id_movimiento_cc > v_mov;
      update movimientos_cuenta_proveedor set saldo_resultante = saldo_resultante + v_ef_nuevo
       where id_proveedor = n.id_proveedor and id_movimiento_cc > v_mov;
      v_deuda := jsonb_build_array(
        jsonb_build_object('id_proveedor', c.id_proveedor, 'cambio', -v_ef),
        jsonb_build_object('id_proveedor', n.id_proveedor, 'cambio', v_ef_nuevo));
    else
      update movimientos_cuenta_proveedor set saldo_resultante = saldo_resultante + (v_ef_nuevo - v_ef)
       where id_proveedor = c.id_proveedor and id_movimiento_cc > v_mov;
      v_deuda := jsonb_build_array(jsonb_build_object('id_proveedor', c.id_proveedor, 'cambio', v_ef_nuevo - v_ef));
    end if;

    update movimientos_cuenta_proveedor
       set id_proveedor = n.id_proveedor, tipo = v_tipo_mov, concepto = left(v_concepto, 200),
           referencia_id = n.numero_comprobante, importe = n.total_comprobante,
           saldo_resultante = case when n.id_proveedor is distinct from c.id_proveedor then v_saldo
                                   else saldo_resultante + (v_ef_nuevo - v_ef) end,
           fecha_operacion = case when fecha_operacion = c.fecha_comprobante then n.fecha_comprobante else fecha_operacion end
     where id_movimiento_cc = v_mov;
    v_antes := v_antes || jsonb_build_object('movimiento_cc', to_jsonb(m));
    n.signo_cta_cte := v_signo;
  end if;

  -- Si cambió la fecha, la acompañan los movimientos propios que tenían la fecha anterior (no toca la deuda).
  -- Con el número compartido con otro comprobante no se sabe de quién son: no se tocan.
  if c.cta_cte_aplicada_at is not null and n.fecha_comprobante is distinct from c.fecha_comprobante
     and not exists (select 1 from comprobantes_compra o where o.id_comprobante <> p_id
                      and o.id_proveedor = n.id_proveedor and o.numero_comprobante = n.numero_comprobante) then
    update movimientos_cuenta_proveedor set fecha_operacion = n.fecha_comprobante
     where fecha_operacion = c.fecha_comprobante
       and id_movimiento_cc in (select t.id_movimiento_cc from comprobante_movimientos_cc(n.id_proveedor, n.numero_comprobante) t
                                 where t.clase = 'propio');
  end if;

  -- Renglones: sólo se escriben los que cambian.
  select coalesce((select lower(valor) <> 'false' from configuracion where clave = 'allow_overselling'), true) into v_sobreventa;
  for j in select * from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) loop
    select * into i from items_compra where id_item = (j ->> 'id_item')::integer and id_comprobante = p_id for update;
    if not found then raise exception 'El renglón % no es de este comprobante', j ->> 'id_item'; end if;
    ni := jsonb_populate_record(i, coalesce((
      select jsonb_object_agg(key, value) from jsonb_each(j)
       where key in ('cantidad','precio_unitario','descuento_pct','importe_total','iva_pct','perc_iibb','perc_iva',
                     'descripcion_original','factor_unidad','id_producto')
    ), '{}'::jsonb));
    continue when ni is not distinct from i;
    if (ni.cantidad is distinct from i.cantidad and ni.cantidad <= 0)
       or (ni.factor_unidad is distinct from i.factor_unidad and ni.factor_unidad <= 0)
       or (ni.precio_unitario is distinct from i.precio_unitario and ni.precio_unitario < 0)
       or (ni.importe_total is distinct from i.importe_total and ni.importe_total < 0)
       or (ni.descuento_pct is distinct from i.descuento_pct and (ni.descuento_pct < 0 or ni.descuento_pct >= 100)) then
      raise exception 'Renglón "%": importes o cantidad inválidos', i.descripcion_original;
    end if;
    if ni.id_producto is distinct from i.id_producto then
      ni.estado_coincidencia := case when ni.id_producto is null then 'PENDIENTE' else 'COINCIDENCIA' end;
    end if;

    v_old_u := i.cantidad * coalesce(nullif(i.factor_unidad, 0), 1);
    v_new_u := ni.cantidad * coalesce(nullif(ni.factor_unidad, 0), 1);
    if ni.id_producto is distinct from i.id_producto or abs(v_new_u - v_old_u) > 0.0001 then
      v_marca := 'comprobante:' || p_id || ':item:' || i.id_item;
      if i.id_producto is not null then
        select * into prod from productos where id_producto = i.id_producto for update;
        select * into st from comprobante_stock(p_id) t where t.id_producto = i.id_producto;
        select coalesce(sum(case when s.tipo_movimiento = 'ENTRADA' then s.cantidad else -s.cantidad end), 0)
          into v_marca_neto from movimientos_stock s where s.referencia_id = v_marca;
        select coalesce(sum(cantidad), 0) into v_marca_pend from ingresos_sin_confirmar where nota = v_marca;

        if v_marca_neto <> 0 or v_marca_pend <> 0 or (coalesce(st.viejo, false) and (st.neto <> 0 or st.pendiente <> 0)) then
          if ni.id_producto is distinct from i.id_producto then
            raise exception 'Renglón "%": ya ingresó stock, no se puede cambiar el producto. Corregí el efecto Stock desde la grilla o borrá el comprobante y cargalo de nuevo.', i.descripcion_original;
          end if;
          if coalesce(st.viejo, false) then
            raise exception 'Renglón "%": el stock se cargó o corrigió sin detalle por renglón; no es seguro cambiar la cantidad.', i.descripcion_original;
          end if;
          if not prod.es_fraccion and v_new_u <> trunc(v_new_u) then
            raise exception '% se maneja por unidad entera', prod.nombre;
          end if;
          if v_marca_pend <> 0 then
            if v_marca_neto <> 0 or abs(v_marca_pend - v_old_u) > 0.0001 then
              raise exception 'Renglón "%": el stock en espera no coincide con la cantidad actual; no es seguro cambiarla.', i.descripcion_original;
            end if;
            -- Todavía no entró al stock: se corrige la cantidad en espera.
            delete from ingresos_sin_confirmar where nota = v_marca
               and id <> (select min(id) from ingresos_sin_confirmar where nota = v_marca);
            update ingresos_sin_confirmar set cantidad = v_new_u where nota = v_marca;
            v_stk := v_stk || jsonb_build_object('id_item', i.id_item, 'cambio', v_new_u - v_old_u, 'en_espera', true);
          else
            if abs(v_marca_neto - v_old_u) > 0.0001 then
              raise exception 'Renglón "%": el stock ingresado (%) no coincide con la cantidad actual (%); no es seguro cambiarla.', i.descripcion_original, v_marca_neto, v_old_u;
            end if;
            if st.contado_despues then
              raise exception 'Renglón "%": % se contó a mano después de este ingreso; no es seguro ajustar el stock. Dejá la cantidad y corregí el stock con un conteo.', i.descripcion_original, prod.nombre;
            end if;
            v_delta := v_new_u - v_old_u;
            v_stock := coalesce(prod.stock_actual, 0) + v_delta;
            if v_delta < 0 and v_stock < 0 and not v_sobreventa then
              raise exception 'Renglón "%": el stock de % quedaría negativo.', i.descripcion_original, prod.nombre;
            end if;
            update productos set stock_actual = v_stock, fecha_actualizacion = now() where id_producto = prod.id_producto;
            insert into movimientos_stock (id_producto, tipo_movimiento, cantidad, stock_resultante, origen, referencia_id, usuario_responsable)
            values (prod.id_producto, case when v_delta > 0 then 'ENTRADA' else 'SALIDA' end, abs(v_delta), v_stock, 'AJUSTE_COMPRA', v_marca, v_user);
            v_stk := v_stk || jsonb_build_object('id_item', i.id_item, 'cambio', v_delta, 'en_espera', false);
          end if;
        end if;
      end if;
    end if;

    update items_compra set
      cantidad = ni.cantidad, precio_unitario = ni.precio_unitario, descuento_pct = ni.descuento_pct,
      importe_total = ni.importe_total, iva_pct = ni.iva_pct, perc_iibb = ni.perc_iibb, perc_iva = ni.perc_iva,
      descripcion_original = ni.descripcion_original, factor_unidad = ni.factor_unidad, id_producto = ni.id_producto,
      estado_coincidencia = ni.estado_coincidencia
     where id_item = i.id_item;
    v_antes := v_antes || jsonb_build_object('renglon', to_jsonb(i));
    v_despues := v_despues || jsonb_build_object('renglon', to_jsonb(ni));
  end loop;

  update comprobantes_compra set
    id_proveedor = n.id_proveedor, tipo_comprobante = n.tipo_comprobante, numero_comprobante = n.numero_comprobante,
    fecha_comprobante = n.fecha_comprobante, subtotal = n.subtotal, total_iva = n.total_iva,
    total_percepciones = n.total_percepciones, perc_iibb = n.perc_iibb, perc_iva = n.perc_iva,
    retenciones = n.retenciones, total_comprobante = n.total_comprobante, nota_revision = n.nota_revision,
    descuento = n.descuento, signo_cta_cte = n.signo_cta_cte,
    fecha_modificacion = now(), usuario_modificacion = v_user
   where id_comprobante = p_id;
  -- El trigger trg_imputa_cta_cte recalcula los efectos al cambiar tipo o proveedor: en un comprobante aprobado
  -- tienen que seguir reflejando lo que ya se aplicó. Esta segunda escritura no vuelve a disparar el trigger.
  update comprobantes_compra
     set imputa_cta_cte = c.imputa_cta_cte, imputa_stock = c.imputa_stock, imputa_costo = c.imputa_costo
   where id_comprobante = p_id;

  insert into auditoria (modulo, accion, descripcion, usuario_responsable, datos_anteriores, datos_nuevos)
  values ('COMPRAS', 'EDITAR_APROBADO',
          'Comprobante ' || c.numero_comprobante || ' (id ' || p_id || ') editado estando aprobado', v_user,
          jsonb_build_object('comprobante', to_jsonb(c), 'cambios', v_antes),
          jsonb_build_object('comprobante', to_jsonb(n), 'cambios', v_despues, 'deuda', v_deuda, 'stock', v_stk));

  return jsonb_build_object('deuda', v_deuda, 'stock', v_stk);
end $function$;

revoke execute on function public.editar_comprobante_aprobado(integer, jsonb, jsonb) from public, anon, service_role;
grant execute on function public.editar_comprobante_aprobado(integer, jsonb, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- Vista previa del borrado: qué cambia en la deuda y en el stock, y si hay algo que lo impide.
-- ---------------------------------------------------------------------------
create or replace function public.borrar_comprobante_previa(p_id integer)
 returns jsonb
 language plpgsql
 stable
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  c comprobantes_compra%rowtype;
  v_propios int; v_pagos int; v_dudosos int; v_efecto numeric; v_deuda numeric;
  v_stock jsonb; v_movs int; v_pend int; v_negativos text; v_sobreventa boolean;
  v_bloqueo text; v_aviso text;
begin
  select * into c from comprobantes_compra where id_comprobante = p_id;
  if not found then raise exception 'Comprobante % no existe', p_id; end if;

  select count(*) filter (where t.clase = 'propio'), count(*) filter (where t.clase = 'pago'),
         count(*) filter (where t.clase = 'dudoso'), coalesce(sum(t.efecto) filter (where t.clase = 'propio'), 0)
    into v_propios, v_pagos, v_dudosos, v_efecto
    from comprobante_movimientos_cc(c.id_proveedor, c.numero_comprobante) t;
  select coalesce((select saldo_deuda from cuentas_proveedor where id_proveedor = c.id_proveedor), 0) into v_deuda;

  select coalesce(jsonb_agg(jsonb_build_object(
           'id_producto', t.id_producto, 'nombre', p.nombre, 'cambio', -t.neto, 'en_espera', t.pendiente,
           'stock_actual', p.stock_actual, 'stock_final', p.stock_actual - t.neto, 'contado_despues', t.contado_despues)
           order by p.nombre), '[]'::jsonb),
         count(*) filter (where t.neto <> 0), coalesce(sum(t.filas_pendientes), 0),
         string_agg(p.nombre, ', ') filter (where t.neto > 0 and p.stock_actual - t.neto < 0)
    into v_stock, v_movs, v_pend, v_negativos
    from comprobante_stock(p_id) t join productos p on p.id_producto = t.id_producto
   where t.neto <> 0 or t.pendiente <> 0;

  select coalesce((select lower(valor) <> 'false' from configuracion where clave = 'allow_overselling'), true) into v_sobreventa;

  if (v_propios > 0 or v_dudosos > 0) and exists (select 1 from comprobantes_compra o where o.id_comprobante <> p_id
        and o.id_proveedor = c.id_proveedor and o.numero_comprobante = c.numero_comprobante) then
    v_bloqueo := 'Hay otro comprobante del mismo proveedor con este número: no se puede saber qué movimiento de cuenta corriente es de cada uno.';
  elsif v_dudosos > 0 then
    v_bloqueo := 'La cuenta corriente tiene movimientos con este número que no se pueden identificar (anulados, en revisión o reversas a mano). Revisalos en la cuenta del proveedor.';
  elsif not v_sobreventa and v_negativos is not null then
    v_bloqueo := 'Quedaría stock negativo y la venta en negativo está desactivada: ' || v_negativos;
  end if;
  if c.cta_cte_aplicada_at is not null and v_propios = 0 then
    v_aviso := 'Figura en la cuenta corriente pero no se encontró su movimiento: la deuda no cambia. Revisala.';
  elsif v_propios > 1 then
    v_aviso := 'Se van a borrar ' || v_propios || ' movimientos de cuenta corriente con este número: revisalos en la cuenta del proveedor (alguno puede ser un pago cargado aparte).';
  elsif c.cta_cte_aplicada_at is null and v_propios = 1 then
    v_aviso := 'El comprobante no figura como aplicado en la cuenta corriente, pero hay un movimiento con su número que se va a borrar: revisalo en la cuenta del proveedor.';
  end if;

  return jsonb_build_object(
    'numero', c.numero_comprobante, 'tipo', c.tipo_comprobante, 'total', c.total_comprobante,
    'deuda_actual', v_deuda, 'deuda_cambio', -v_efecto, 'deuda_final', v_deuda - v_efecto,
    'movimientos_cc', v_propios, 'pagos_conservados', v_pagos,
    'movimientos_stock', v_movs, 'ingresos_en_espera', v_pend, 'stock', v_stock,
    'costos_aplicados', coalesce((c.confirmacion_costos ->> 'aplicado')::boolean, false),
    'bloqueo', v_bloqueo, 'aviso', v_aviso);
end $function$;

revoke execute on function public.borrar_comprobante_previa(integer) from public, anon, authenticated;
grant execute on function public.borrar_comprobante_previa(integer) to service_role;

-- ---------------------------------------------------------------------------
-- Borrar (misma firma que la función que ya existe en producción).
-- ---------------------------------------------------------------------------
create or replace function public.borrar_comprobante(p_id integer, p_usuario text)
 returns text
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  c comprobantes_compra%rowtype; m record; st record; v_previa jsonb; v_items jsonb; v_stock numeric;
begin
  select * into c from comprobantes_compra where id_comprobante = p_id for update;
  if not found then raise exception 'Comprobante % no existe', p_id; end if;
  -- Bloquea los productos antes de calcular, para que el stock no cambie en el medio.
  perform 1 from productos where id_producto in (select t.id_producto from comprobante_stock(p_id) t)
    order by id_producto for update;
  v_previa := borrar_comprobante_previa(p_id);
  if v_previa ->> 'bloqueo' is not null then raise exception '%', v_previa ->> 'bloqueo'; end if;
  select coalesce(jsonb_agg(to_jsonb(i) order by i.id_item), '[]'::jsonb) into v_items from items_compra i where i.id_comprobante = p_id;

  -- Stock: un movimiento inverso por producto (queda referenciado al id del comprobante).
  for st in select * from comprobante_stock(p_id) t where t.neto <> 0 loop
    update productos set stock_actual = coalesce(stock_actual, 0) - st.neto, fecha_actualizacion = now()
     where id_producto = st.id_producto returning stock_actual into v_stock;
    insert into movimientos_stock (id_producto, tipo_movimiento, cantidad, stock_resultante, origen, referencia_id, usuario_responsable)
    values (st.id_producto, case when st.neto > 0 then 'SALIDA' else 'ENTRADA' end, abs(st.neto), v_stock,
            'REVERSA_COMPRA', p_id::text, left(p_usuario, 150));
  end loop;
  -- Lo que estaba en espera nunca entró al stock: se quita para que no entre después.
  delete from ingresos_sin_confirmar where nota like 'comprobante:' || p_id::text || ':item:%';

  -- Cuenta corriente: sólo los movimientos propios; los pagos cargados a mano se conservan.
  for m in
    select mv.*, t.efecto from comprobante_movimientos_cc(c.id_proveedor, c.numero_comprobante) t
      join movimientos_cuenta_proveedor mv on mv.id_movimiento_cc = t.id_movimiento_cc
     where t.clase = 'propio' order by mv.id_movimiento_cc desc
  loop
    update movimientos_cuenta_proveedor set saldo_resultante = saldo_resultante - m.efecto
     where id_proveedor = m.id_proveedor and id_movimiento_cc > m.id_movimiento_cc;
    insert into cuentas_proveedor (id_proveedor, saldo_deuda) values (m.id_proveedor, 0) on conflict (id_proveedor) do nothing;
    update cuentas_proveedor set saldo_deuda = saldo_deuda - m.efecto, fecha_actualizacion = now() where id_proveedor = m.id_proveedor;
    update archivos_procesados set id_movimiento_cc = null where id_movimiento_cc = m.id_movimiento_cc;
    delete from movimientos_cuenta_proveedor where id_movimiento_cc = m.id_movimiento_cc;
  end loop;

  delete from avisos where id_comprobante = p_id;
  update archivos_procesados set id_comprobante = null, estado = 'revision' where id_comprobante = p_id;
  insert into auditoria (modulo, accion, descripcion, usuario_responsable, datos_anteriores, datos_nuevos)
  values ('comprobantes', 'BORRAR',
          'Comprobante ' || c.numero_comprobante || ' borrado (' || (v_previa ->> 'movimientos_cc') || ' mov. cta cte y '
            || (v_previa ->> 'movimientos_stock') || ' mov. de stock revertidos)',
          left(p_usuario, 150), to_jsonb(c) || jsonb_build_object('items', v_items), v_previa);
  delete from items_compra where id_comprobante = p_id;
  delete from comprobantes_compra where id_comprobante = p_id;
  return 'ok';
end $function$;

revoke execute on function public.borrar_comprobante(integer, text) from public, anon, authenticated;
grant execute on function public.borrar_comprobante(integer, text) to service_role;

-- Verificación (solo lectura):
--   select has_function_privilege('anon', 'public.editar_comprobante_aprobado(integer,jsonb,jsonb)', 'EXECUTE');  -- false
--   select has_function_privilege('authenticated', 'public.borrar_comprobante(integer,text)', 'EXECUTE');         -- false
--   select public.borrar_comprobante_previa(<id de un comprobante>);                                              -- no escribe
