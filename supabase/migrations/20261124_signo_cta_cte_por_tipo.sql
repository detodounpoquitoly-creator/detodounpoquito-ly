-- Cuenta corriente de proveedores: el signo sale del tipo de comprobante, no de "todo suma salvo NOTA_CREDITO%".
-- Antes aplicar_cta_cte imputaba como DEBITO (suma deuda) todo lo aprobado salvo NOTA_CREDITO%, por eso las
-- transferencias/recibos quedaban sin imputar o sumaban deuda. (resolver_comprobante NO imputa cuenta corriente:
-- solo cambia el estado y aplica costos; no hace falta tocarla.)
--
-- Regla del signo (en este orden):
--   1) regla_impacto_proveedor(proveedor, tipo).accion_cta_cte: suma = debe (+1), resta = haber (-1), sin_accion = no imputa.
--   2) tipos_comprobante.movimiento: debe = +1, haber = -1, neutral = no imputa.
--   3) tipo desconocido: no imputa (se informa en 'omitidos'); nunca se adivina.
-- Tipo de movimiento: debe -> DEBITO; haber -> PAGO (TRANSFERENCIA/PAGO/RECIBO*) o CREDITO (resto, ej. notas de crédito),
-- igual que el historial. Importe siempre positivo; el saldo resta en haber. También se guarda signo_cta_cte (+1/-1).

create or replace function public.signo_cta_cte_comprobante(p_id_proveedor integer, p_tipo text)
 returns smallint
 language sql
 stable
 set search_path to 'public'
as $function$
  select coalesce(
    (select case accion_cta_cte when 'suma' then 1 when 'resta' then -1 else 0 end::smallint
       from regla_impacto_proveedor
      where id_proveedor = p_id_proveedor and tipo_comprobante = p_tipo and accion_cta_cte is not null),
    (select case movimiento when 'debe' then 1 when 'haber' then -1 else 0 end::smallint
       from tipos_comprobante where nombre = p_tipo),
    0::smallint)
$function$;

create or replace function public.aplicar_cta_cte(p_simular boolean default true, p_id_comprobante integer default null)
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
    where c.estado = 'APROBADO' and coalesce(c.imputa_cta_cte,false) and c.cta_cte_aplicada_at is null and c.id_proveedor <> 3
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
