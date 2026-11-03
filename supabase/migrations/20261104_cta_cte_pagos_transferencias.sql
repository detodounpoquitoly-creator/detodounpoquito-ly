-- Pagos, transferencias y recibos impactan en la cuenta corriente del proveedor (haber).
-- Presupuestos, pedidos y tickets se registran sin impacto en cuenta corriente ni stock.
-- NO APLICAR sin confirmación explícita de Ly.

create or replace function calc_imputa_cta_cte() returns trigger
language plpgsql as $$
declare r text; s boolean; v boolean;
begin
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
end $$;
