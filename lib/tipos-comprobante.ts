// Tipos de comprobante comerciales. Fuente única para formularios, filtros, tabla, API y etiquetas.
// Notas y facturas siguen la letra fiscal (A, B, C, M, X). Pagos, transferencias y recibos son movimientos de Haber.

export type Movimiento = "debe" | "haber" | "neutral";

export const TIPOS_COMPROBANTE = [
  "FACTURA_A", "FACTURA_B", "FACTURA_C", "FACTURA_M", "FACTURA_X",
  "NOTA_CREDITO_A", "NOTA_CREDITO_B", "NOTA_CREDITO_C", "NOTA_CREDITO_M", "NOTA_CREDITO_X",
  "NOTA_DEBITO_A", "NOTA_DEBITO_B", "NOTA_DEBITO_C", "NOTA_DEBITO_M", "NOTA_DEBITO_X",
  "COMPROBANTE_X", "REMITO", "REMITO_X", "PRESUPUESTO", "PEDIDO", "TICKET",
  "RECIBO_A", "RECIBO_B", "RECIBO_C", "RECIBO_X",
  "PAGO", "TRANSFERENCIA",
] as const;

export const TIPOS_PAGO = ["PAGO", "TRANSFERENCIA"] as const;

const NOMBRES_BASE: Record<string, string> = {
  FACTURA: "Factura",
  NOTA_CREDITO: "Nota de Crédito",
  NOTA_DEBITO: "Nota de Débito",
  RECIBO: "Recibo",
  REMITO: "Remito",
  COMPROBANTE_X: "Comprobante X",
  PRESUPUESTO: "Presupuesto",
  PEDIDO: "Pedido",
  TICKET: "Ticket",
  PAGO: "Pago",
  TRANSFERENCIA: "Transferencia",
};

// Nombre literal del tipo tal como viene del papel ("Presupuesto X" se guarda como "Presupuesto X").
// Solo recorta espacios: no cambia mayúsculas ni convierte espacios en "_".
export const normalizarTipo = (t: string) => t.trim().replace(/\s+/g, " ");

// Clave interna solo para comparar con el catálogo ("factura a" y "FACTURA_A" dan "FACTURA_A").
// No usar para guardar ni para mostrar: un nombre literal como "Presupuesto X" no es el código "PRESUPUESTO_X".
export const claveTipo = (t: string) => t.trim().toUpperCase().replace(/[\s-]+/g, "_");

export const esTipoPago = (t: string) => (TIPOS_PAGO as readonly string[]).includes(claveTipo(t));
export const esNotaCredito = (t: string) => claveTipo(t).startsWith("NOTA_CREDITO");

// Etiqueta legible: "FACTURA_A" → "Factura A", "NOTA_CREDITO_B" → "Nota de Crédito B", "REMITO" → "Remito".
export function labelTipoComprobante(t: string): string {
  const up = claveTipo(t);
  const m = up.match(/^(FACTURA|NOTA_CREDITO|NOTA_DEBITO|RECIBO|REMITO)(?:_([ABCMX]))?$/);
  if (m) return m[2] ? `${NOMBRES_BASE[m[1]]} ${m[2]}` : NOMBRES_BASE[m[1]];
  return NOMBRES_BASE[up] ?? t.replace(/_/g, " ");
}

// SIN USO para efectos (paso 2, reglas únicas): cuenta corriente, stock y costo salen solo de
// regla_impacto_proveedor.accion_*. Queda como etiqueta del catálogo; no usar para decidir signos ni impactos.
export function movimientoDeTipo(t: string): Movimiento {
  const up = claveTipo(t);
  if (/^(PAGO|TRANSFERENCIA|RECIBO|NOTA_CREDITO)/.test(up)) return "haber";
  if (/^(FACTURA|NOTA_DEBITO|COMPROBANTE_X)/.test(up)) return "debe";
  return "neutral";
}

// Lista del catálogo como objetos, para usar donde se necesita id/movimiento sin consultar la base.
export const CATALOGO_TIPOS = TIPOS_COMPROBANTE.map((nombre) => ({
  nombre,
  movimiento: movimientoDeTipo(nombre),
  es_custom: false,
}));
