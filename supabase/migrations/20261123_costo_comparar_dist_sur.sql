-- Distribuidora del Sur, comprobante X (presupuesto): el costo se compara contra la base y se confirma en el panel
-- (igual = solo se registra; mayor o menor = aviso y confirmación). "compara" cuenta como efecto de costo.
update public.regla_impacto_proveedor
   set accion_costo = 'compara', actualizado_por = 'regla Ly: comparar costo', actualizado_at = now()
 where id_proveedor = 12 and tipo_comprobante = 'COMPROBANTE_X';
