-- Etapa 2 de la carga de comprobantes (pedido de Ly, 21/12/2026): corregir_impacto_comprobante.
--  a) Cambiar la cuenta de Suma a Resta (o al revés) con la cuenta ya aplicada: se deshace y se vuelve a
--     aplicar con el signo nuevo en un solo paso (antes decía "no había nada que corregir").
--  b) Prender stock o costo sin renglones vinculados: frena con "Faltan renglones..." en vez de no hacer nada.
-- Se parte de la definición EN VIVO (no de un archivo): se le aplican solo estos cambios.
-- Respaldo: la definición anterior queda en configuracion.clave = 'respaldo_fn_corregir_impacto_20261221'.
-- Volver atrás: do $$ begin execute (select valor from configuracion where clave = 'respaldo_fn_corregir_impacto_20261221'); end $$;
do $mig$
declare
  d text; o text;
begin
  select pg_get_functiondef('public.corregir_impacto_comprobante(integer,boolean,boolean,text,text,boolean,boolean,text,text)'::regprocedure) into d;
  if position('Etapa 2 (21/12)' in d) > 0 then
    raise notice 'corregir_impacto_comprobante ya tiene la Etapa 2';
    return;
  end if;
  if not exists (select 1 from configuracion where clave = 'respaldo_fn_corregir_impacto_20261221') then
    insert into configuracion (clave, valor, actualizado_en) values ('respaldo_fn_corregir_impacto_20261221', d, now());
  end if;

  o := d;
  d := replace(d, '  v_aud text;', $r$  v_aud text;
  v_cc_neto_ini numeric;$r$);
  if d = o then raise exception 'No se encontró el ancla de variables'; end if;

  o := d;
  d := replace(d, '  -- Requisitos', $r$  -- Etapa 2 (21/12): signo deseado de la cuenta, siempre que la cuenta quede tildada.
  v_cc_neto_ini := v_cc_neto;
  if p_cta is true then
    sgn := case p_cta_accion when 'suma' then 1 when 'resta' then -1 else null end;
    if sgn is null then
      sgn := nullif(public.signo_cta_cte_efectivo(c.efecto_cta_cte, c.id_proveedor, c.tipo_comprobante), 0);
    end if;
    if sgn is null then
      sgn := case when c.tipo_comprobante ~* 'NOTA_CREDITO|RECIBO' then -1 else 1 end;
    end if;
    if v_cc_neto <> 0 and sign(v_cc_neto) <> sgn and not (coalesce(c.total_comprobante, 0) > 0) then
      raise exception 'El comprobante no tiene total: no se puede cambiar el signo en la cuenta corriente';
    end if;
  end if;
  -- Etapa 2 (21/12): stock o costo sin renglones vinculados no se aplican en silencio.
  if p_stock is true and v_total_neto = 0
     and not exists (select 1 from items_compra
                      where id_comprobante = p_id and id_producto is not null and cantidad > 0
                        and coalesce(estado_coincidencia, '') not in ('IGNORAR', 'DESCARTADO'))
     and not exists (select 1 from ingresos_sin_confirmar where nota like 'comprobante:' || p_id::text || ':%') then
    raise exception 'Faltan renglones para sumar stock: el comprobante no tiene renglones vinculados a un producto';
  end if;
  if p_costo is true and not v_costo_real and c.tipo_comprobante !~~* 'NOTA_%'
     and not exists (select 1 from items_compra
                      where id_comprobante = p_id and id_producto is not null and cantidad > 0
                        and coalesce(estado_coincidencia, '') not in ('IGNORAR', 'DESCARTADO')) then
    raise exception 'Faltan renglones para aplicar el costo: el comprobante no tiene renglones vinculados a un producto';
  end if;
  -- Requisitos$r$);
  if d = o then raise exception 'No se encontró el ancla de requisitos'; end if;

  o := d;
  d := replace(d, '  -- 1) Cuenta corriente: aplicar el neto que falta o devolver el que está aplicado', $r$  -- Etapa 2 (21/12): la cuenta ya aplicada con el signo contrario se deshace acá y se vuelve a aplicar abajo.
  if p_cta is true and v_cc_neto <> 0 and sign(v_cc_neto) <> sgn then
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
       'Corrección reversa (cambio de signo) ' || ref, c.numero_comprobante, abs(v_cc_neto), nuevo, v_user,
       current_date, now(), false);
    insert into cuentas_proveedor (id_proveedor, saldo_deuda, fecha_actualizacion)
    values (c.id_proveedor, nuevo, now())
      on conflict (id_proveedor) do update set saldo_deuda = excluded.saldo_deuda, fecha_actualizacion = now();
    update comprobantes_compra set cta_cte_aplicada_at = null, signo_cta_cte = null where id_comprobante = p_id;
    v_cc_rev := 1;
    v_cc_neto := 0;
  end if;
  -- 1) Cuenta corriente: aplicar el neto que falta o devolver el que está aplicado$r$);
  if d = o then raise exception 'No se encontró el ancla de la cuenta corriente'; end if;

  o := d;
  d := replace(d, $r$'cuenta_neta', v_cc_neto$r$, $r$'cuenta_neta', coalesce(v_cc_neto_ini, v_cc_neto)$r$);
  d := replace(d, $r$'cuenta_antes', v_cc_neto$r$, $r$'cuenta_antes', coalesce(v_cc_neto_ini, v_cc_neto)$r$);
  if d = o then raise exception 'No se encontró el ancla de auditoría'; end if;

  execute d;
end $mig$;
