-- Conciliación de cuenta corriente por comprobante: lo registra lib/scripts/procesar-comprobante.ts cuando
-- aplicar_cta_cte (simulación) no coincide con el comprobante procesado. Incluye el análisis de la numeración
-- del proveedor (huecos) y los comprobantes del proveedor pendientes de aprobar o de imputar.
alter table public.comprobantes_compra add column if not exists conciliacion jsonb;

comment on column public.comprobantes_compra.conciliacion is
  'Desajuste de cuenta corriente detectado por el proceso automático (simulación, huecos de numeración, pendientes).';
