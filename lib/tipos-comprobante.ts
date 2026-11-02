// Tipos de comprobante comerciales. Fuente única para formularios y filtros.
// Notas y facturas siguen la letra fiscal (A, B, C, M, X). Pagos y recibos son movimientos de Haber.
export const TIPOS_COMPROBANTE = [
  "FACTURA_A", "FACTURA_B", "FACTURA_C", "FACTURA_M", "FACTURA_X",
  "NOTA_CREDITO_A", "NOTA_CREDITO_B", "NOTA_CREDITO_C", "NOTA_CREDITO_M", "NOTA_CREDITO_X",
  "NOTA_DEBITO_A", "NOTA_DEBITO_B", "NOTA_DEBITO_C", "NOTA_DEBITO_M", "NOTA_DEBITO_X",
  "REMITO", "REMITO_X", "PRESUPUESTO", "PEDIDO", "TICKET",
  "RECIBO_A", "RECIBO_B", "RECIBO_C", "RECIBO_X",
  "PAGO", "TRANSFERENCIA",
] as const;

export const TIPOS_PAGO = ["PAGO", "TRANSFERENCIA"] as const;

export const esTipoPago = (t: string) => (TIPOS_PAGO as readonly string[]).includes(t);
export const esNotaCredito = (t: string) => t.toUpperCase().startsWith("NOTA_CREDITO");
