-- Efecto de costo binario (Sí = suma / No = sin_accion). Dos reglas de notas de crédito tenían accion_costo = 'resta':
--   proveedor 27 NOTA_CREDITO_A  (cuenta resta, stock sin_accion, costo resta)
--   proveedor 60 NOTA_CREDITO_X  (cuenta resta, stock resta,      costo resta)
-- Las notas no actualizan costos (resolver_comprobante y v_costos_comprobante las excluyen), así que el cambio no altera ningún cálculo.
-- Solo toca regla_impacto_proveedor (configuración); no toca productos, comprobantes_compra, items_compra ni historial_costos.
update public.regla_impacto_proveedor
   set accion_costo = 'sin_accion', actualizado_por = 'costo binario Si/No', actualizado_at = now()
 where accion_costo = 'resta'
   and (id_proveedor, tipo_comprobante) in ((27, 'NOTA_CREDITO_A'), (60, 'NOTA_CREDITO_X'));
