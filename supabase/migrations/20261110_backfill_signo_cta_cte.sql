-- Backfill ÚNICO de signo_cta_cte para comprobantes aplicados antes de la 20261105.
-- NO APLICAR sin confirmación explícita de Ly (escribe en datos vivos).
--
-- El signo sale del neto REAL de movimientos_cuenta_proveedor (referencia = numero o 'COMP_'||id),
-- no de la regla del proveedor ni del tipo: así la reversa queda determinística y coincide con lo que está en saldo.
-- Medido en live antes de escribir: 338 marcados sin signo; 332 con neto distinto de 0 (se actualizan);
-- 6 marcados sin ningún movimiento (no se tocan: la reversa los rechaza con error claro; revisar a mano).

with neto as (
  select c.id_comprobante,
         coalesce(sum(case when m.tipo = 'DEBITO' then m.importe else -m.importe end), 0) as n
    from comprobantes_compra c
    left join movimientos_cuenta_proveedor m
      on m.id_proveedor = c.id_proveedor
     and m.referencia_id in (c.numero_comprobante, 'COMP_' || c.id_comprobante)
   where c.cta_cte_aplicada_at is not null
     and c.signo_cta_cte is null
   group by c.id_comprobante
)
update comprobantes_compra c
   set signo_cta_cte = case when n.n > 0 then 1 else -1 end
  from neto n
 where c.id_comprobante = n.id_comprobante
   and n.n <> 0;
