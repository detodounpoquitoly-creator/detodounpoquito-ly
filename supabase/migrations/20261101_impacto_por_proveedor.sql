-- Impacto por proveedor: documento_cta_cte (ya existente) define cuenta corriente; afecta_stock define stock.
-- Default true: con el default el comportamiento de los comprobantes existentes no cambia.
ALTER TABLE public.proveedores ADD COLUMN IF NOT EXISTS afecta_stock boolean NOT NULL DEFAULT true;

-- Trigger: a las notas de crédito nunca les impacta stock; al resto le suma el flag del proveedor.
CREATE OR REPLACE FUNCTION public.calc_imputa_cta_cte()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
declare r text; s boolean; v boolean;
begin
  select documento_cta_cte, afecta_stock into r, s from proveedores where id_proveedor = new.id_proveedor;
  if new.tipo_comprobante like 'NOTA%' then v := true;
  elsif coalesce(r,'FACTURA') = 'REMITO' then v := (new.tipo_comprobante = 'REMITO');
  else v := (new.tipo_comprobante <> 'REMITO');
  end if;
  new.imputa_cta_cte := v;
  if new.tipo_comprobante like 'NOTA%' then new.imputa_stock := false;
  else new.imputa_stock := v and coalesce(s, true);
  end if;
  return new;
end $function$;

-- Aprobación con impacto editable por comprobante. Notas de crédito suman CREDITO (restan deuda),
-- el saldo sale de cuentas_proveedor y al impactar se marca el archivo de Drive como 'impactado'.
CREATE OR REPLACE FUNCTION public.resolver_comprobante(p_id integer, p_accion text, p_nota text DEFAULT NULL::text, p_cta_cte boolean DEFAULT NULL::boolean, p_stock boolean DEFAULT NULL::boolean)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
declare
  v_user   text;
  v_estado text;
  v_prov   integer;
  v_total  numeric;
  v_num    text;
  v_fecha  date;
  v_tipo   text;
  v_imputa boolean;
  v_saldo  numeric;
  v_nuevo  numeric;
  v_signo  integer;
  v_mov    integer;
begin
  if not (public.es_admin() or public.tiene_permiso('compras')) then raise exception 'No autorizado'; end if;
  if p_accion not in ('APROBAR','REVISAR') then raise exception 'Accion invalida'; end if;

  select estado, id_proveedor, total_comprobante, numero_comprobante, fecha_comprobante, tipo_comprobante,
         coalesce(p_cta_cte, imputa_cta_cte, true)
    into v_estado, v_prov, v_total, v_num, v_fecha, v_tipo, v_imputa
    from comprobantes_compra
   where id_comprobante = p_id
   for update;

  if not found then raise exception 'Comprobante inexistente'; end if;
  if v_estado not in ('CARGADO','REVISAR') then
    raise exception 'El comprobante ya esta en estado %', v_estado;
  end if;

  select coalesce(nombre, auth.uid()::text) into v_user from perfiles where id = auth.uid();

  update comprobantes_compra
     set estado           = case when p_accion = 'APROBAR' then 'APROBADO' else 'REVISAR' end,
         nota_revision    = nullif(trim(coalesce(p_nota, '')), ''),
         imputa_cta_cte   = coalesce(p_cta_cte, imputa_cta_cte),
         imputa_stock     = coalesce(p_stock, imputa_stock),
         aprobado_por     = case when p_accion = 'APROBAR' then v_user else aprobado_por end,
         fecha_aprobacion = case when p_accion = 'APROBAR' then now() else fecha_aprobacion end
   where id_comprobante = p_id;

  -- Impactar CC solo al aprobar, si corresponde y no fue registrado antes (por número o por la referencia COMP_ de la pantalla de compras).
  if p_accion = 'APROBAR' and v_imputa then
    if not exists (
      select 1 from movimientos_cuenta_proveedor
       where id_proveedor = v_prov
         and referencia_id in (v_num, 'COMP_' || p_id)
    ) then
      v_signo := case when v_tipo like 'NOTA_CREDITO%' then -1 else 1 end;

      select coalesce((select saldo_deuda from cuentas_proveedor where id_proveedor = v_prov), 0) into v_saldo;
      v_nuevo := v_saldo + v_signo * v_total;

      insert into movimientos_cuenta_proveedor
        (id_proveedor, tipo, concepto, referencia_id, importe, saldo_resultante,
         usuario_responsable, fecha_operacion, fecha_registro)
      values
        (v_prov, case when v_signo < 0 then 'CREDITO' else 'DEBITO' end,
         case when v_signo < 0 then 'Nota de crédito ' else 'Factura ' end || v_num,
         v_num, v_total, v_nuevo, v_user, v_fecha, now())
      returning id_movimiento_cc into v_mov;

      insert into cuentas_proveedor (id_proveedor, saldo_deuda, fecha_actualizacion)
      values (v_prov, v_nuevo, now())
      on conflict (id_proveedor) do update
        set saldo_deuda        = v_nuevo,
            fecha_actualizacion = now();

      update comprobantes_compra
         set cta_cte_aplicada_at = now()
       where id_comprobante = p_id;

      update archivos_procesados
         set estado = 'impactado', id_movimiento_cc = v_mov
       where id_comprobante = p_id;
    end if;
  end if;

  return case when p_accion = 'APROBAR' then 'APROBADO' else 'REVISAR' end;
end;
$function$;

-- La función de la migración anterior (marcar_archivo_impactado) queda sin uso: la marca la hace resolver_comprobante.
DROP FUNCTION IF EXISTS public.marcar_archivo_impactado(integer, integer);
