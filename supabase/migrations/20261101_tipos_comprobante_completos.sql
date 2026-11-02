-- Catálogo completo de tipos comerciales (AFIP: A, B, C, M, X según corresponda) y reglas de impacto.
insert into public.tipos_comprobante (nombre, movimiento, activo, es_custom)
select v.nombre, v.movimiento, true, false
from (values
  ('FACTURA_A','debe'),('FACTURA_B','debe'),('FACTURA_C','debe'),('FACTURA_M','debe'),('FACTURA_X','debe'),
  ('NOTA_CREDITO_A','haber'),('NOTA_CREDITO_B','haber'),('NOTA_CREDITO_C','haber'),('NOTA_CREDITO_M','haber'),('NOTA_CREDITO_X','haber'),
  ('NOTA_DEBITO_A','debe'),('NOTA_DEBITO_B','debe'),('NOTA_DEBITO_C','debe'),('NOTA_DEBITO_M','debe'),('NOTA_DEBITO_X','debe'),
  ('RECIBO_A','haber'),('RECIBO_B','haber'),('RECIBO_C','haber'),('RECIBO_X','haber'),
  ('REMITO','neutral'),('REMITO_X','neutral'),
  ('PRESUPUESTO','neutral'),('PEDIDO','neutral'),('TICKET','neutral'),
  ('PAGO','haber'),('TRANSFERENCIA','haber')
) as v(nombre, movimiento)
where not exists (select 1 from public.tipos_comprobante t where t.nombre = v.nombre);

-- Impacto por tipo. Notas (crédito y débito) siempre impactan cuenta corriente y nunca stock.
-- Remitos y facturas siguen el documento_cta_cte del proveedor. Presupuestos, pedidos, tickets, recibos y pagos no impactan.
create or replace function public.calc_imputa_cta_cte()
 returns trigger
 language plpgsql
as $function$
declare r text; s boolean; v boolean;
begin
  select documento_cta_cte, afecta_stock into r, s from proveedores where id_proveedor = new.id_proveedor;
  if new.tipo_comprobante like 'NOTA%' then v := true;
  elsif new.tipo_comprobante like 'REMITO%' then v := (coalesce(r,'FACTURA') = 'REMITO');
  elsif new.tipo_comprobante like 'FACTURA%' then v := (coalesce(r,'FACTURA') <> 'REMITO');
  elsif new.tipo_comprobante in ('PRESUPUESTO','PEDIDO','TICKET','PAGO','TRANSFERENCIA') or new.tipo_comprobante like 'RECIBO%' then v := false;
  else v := (coalesce(r,'FACTURA') <> 'REMITO');
  end if;
  new.imputa_cta_cte := v;
  if new.tipo_comprobante like 'NOTA%' then new.imputa_stock := false;
  else new.imputa_stock := v and coalesce(s, true);
  end if;
  return new;
end $function$;
