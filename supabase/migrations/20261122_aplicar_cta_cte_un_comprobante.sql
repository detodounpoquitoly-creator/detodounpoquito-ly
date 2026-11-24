-- aplicar_cta_cte: permite imputar UN comprobante (p_id_comprobante) en vez de todos los pendientes.
-- Motivo: al aprobar, /api/admin/comprobantes/[id]/confirmar simulaba la imputación global y exigía
-- exactamente 1 comprobante; con otros pendientes nunca coincidía y quedaba "pendiente de aplicar".
-- Sin p_id_comprobante (NULL) se comporta igual que antes. NO imputa nada por sí sola.

drop function if exists public.aplicar_cta_cte(boolean);

create or replace function public.aplicar_cta_cte(p_simular boolean default true, p_id_comprobante integer default null)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare r record; v_saldo numeric; v_prov int := -1; v_user text; v_nc boolean; v_ya boolean;
  v_res jsonb := '[]'::jsonb; v_n int := 0; v_total numeric := 0; v_marcados int := 0;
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
    v_ya := exists (select 1 from movimientos_cuenta_proveedor m where m.id_proveedor = r.id_proveedor and m.referencia_id = r.numero_comprobante);
    v_nc := r.tipo_comprobante ilike 'NOTA_CREDITO%';
    if v_ya then
      v_marcados := v_marcados + 1;
      if not p_simular then update comprobantes_compra set cta_cte_aplicada_at = now() where id_comprobante = r.id_comprobante; end if;
      continue;
    end if;
    v_saldo := v_saldo + case when v_nc then -r.total_comprobante else r.total_comprobante end;
    v_n := v_n + 1;
    v_total := v_total + case when v_nc then -r.total_comprobante else r.total_comprobante end;
    if not p_simular then
      insert into movimientos_cuenta_proveedor (id_proveedor, tipo, concepto, referencia_id, importe, saldo_resultante, usuario_responsable, fecha_operacion)
      values (r.id_proveedor, case when v_nc then 'CREDITO' else 'DEBITO' end,
              case when v_nc then 'Nota de crédito ' else 'Comprobante ' end || r.numero_comprobante,
              r.numero_comprobante, r.total_comprobante, v_saldo, v_user, r.fecha_comprobante);
      update cuentas_proveedor set saldo_deuda = v_saldo, fecha_actualizacion = now() where id_proveedor = r.id_proveedor;
      update comprobantes_compra set cta_cte_aplicada_at = now() where id_comprobante = r.id_comprobante;
    end if;
  end loop;
  if not p_simular then
    insert into auditoria (modulo, accion, descripcion, usuario_responsable)
    values ('PROVEEDORES', 'APLICAR_CTA_CTE', v_n||' comprobantes aplicados, neto $'||v_total, v_user);
  end if;
  return jsonb_build_object('simulacion', p_simular, 'comprobantes', v_n, 'ya_estaban', v_marcados, 'deuda_neta', v_total);
end $function$;

revoke execute on function public.aplicar_cta_cte(boolean, integer) from public, anon;
grant execute on function public.aplicar_cta_cte(boolean, integer) to authenticated, service_role;
