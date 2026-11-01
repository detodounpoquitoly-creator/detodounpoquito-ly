-- Auditoría de cuentas corrientes (solo lectura). Compara cuentas_proveedor.saldo_deuda con la suma de movimientos
-- (DEBITO suma; CREDITO y PAGO restan) y muestra el nombre del proveedor.
select p.id_proveedor, p.razon_social as proveedor, c.saldo_deuda, round(coalesce(m.calc,0)::numeric,2) as calculado,
       round((coalesce(c.saldo_deuda,0)-coalesce(m.calc,0))::numeric,2) as diferencia
from proveedores p
left join cuentas_proveedor c on c.id_proveedor = p.id_proveedor
left join (select id_proveedor, sum(case when tipo='DEBITO' then importe when tipo in ('CREDITO','PAGO') then -importe end) calc
           from movimientos_cuenta_proveedor group by 1) m on m.id_proveedor = p.id_proveedor
where abs(coalesce(c.saldo_deuda,0)-coalesce(m.calc,0)) > 0.01
order by abs(coalesce(c.saldo_deuda,0)-coalesce(m.calc,0)) desc;

-- Movimientos pendientes de revisión (concepto "EN REVISION") por proveedor.
select p.razon_social as proveedor, m.id_movimiento_cc, m.tipo, m.importe, m.fecha_registro::date as fecha, m.concepto
from movimientos_cuenta_proveedor m join proveedores p on p.id_proveedor = m.id_proveedor
where m.concepto ilike '%EN REVISION%'
order by p.razon_social, m.fecha_registro;
