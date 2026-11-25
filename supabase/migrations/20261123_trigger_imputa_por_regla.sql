-- El trigger que fija imputa_cta_cte / imputa_stock usaba solo reglas viejas por tipo y pisaba los efectos
-- de cada proveedor. Ahora: (1) solo se recalcula si cambia el tipo o el proveedor (no pisa lo que se elige
-- a mano al guardar), (2) si hay regla del proveedor para ese tipo, manda la regla (cuenta, stock y costo),
-- (3) si no hay regla, queda la lógica anterior.
create or replace function public.calc_imputa_cta_cte()
 returns trigger
 language plpgsql
 set search_path to 'public', 'extensions', 'pg_temp'
as $function$
declare r text; s boolean; v boolean; rg record;
begin
  if tg_op = 'UPDATE'
     and new.tipo_comprobante is not distinct from old.tipo_comprobante
     and new.id_proveedor is not distinct from old.id_proveedor then
    return new;
  end if;

  select accion_cta_cte, accion_stock, accion_costo into rg
    from regla_impacto_proveedor
    where id_proveedor = new.id_proveedor and tipo_comprobante = new.tipo_comprobante and accion_cta_cte is not null;
  if found then
    new.imputa_cta_cte := rg.accion_cta_cte <> 'sin_accion';
    new.imputa_stock := coalesce(rg.accion_stock, 'sin_accion') <> 'sin_accion';
    new.imputa_costo := coalesce(rg.accion_costo, 'sin_accion') <> 'sin_accion';
    return new;
  end if;

  select documento_cta_cte, afecta_stock into r, s from proveedores where id_proveedor = new.id_proveedor;
  if new.tipo_comprobante like 'NOTA%' then v := true;
  elsif new.tipo_comprobante like 'REMITO%' then v := (coalesce(r,'FACTURA') = 'REMITO');
  elsif new.tipo_comprobante like 'FACTURA%' then v := (coalesce(r,'FACTURA') <> 'REMITO');
  elsif new.tipo_comprobante in ('PAGO','TRANSFERENCIA') or new.tipo_comprobante like 'RECIBO%' then v := true;
  elsif new.tipo_comprobante in ('PRESUPUESTO','PEDIDO','TICKET') then v := false;
  else v := (coalesce(r,'FACTURA') <> 'REMITO');
  end if;
  new.imputa_cta_cte := v;
  if new.tipo_comprobante like 'NOTA%'
     or new.tipo_comprobante in ('PAGO','TRANSFERENCIA','PRESUPUESTO','PEDIDO','TICKET')
     or new.tipo_comprobante like 'RECIBO%' then
    new.imputa_stock := false;
  else
    new.imputa_stock := v and coalesce(s, true);
  end if;
  return new;
end $function$;
