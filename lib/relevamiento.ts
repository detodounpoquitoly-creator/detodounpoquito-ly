// Relevamiento local (objetivo mínimo 1): solo junta información, no edita nada.
// Lo que la empleada anota vive en su navegador y sale como CSV/JSON/resumen
// para que Ly lo revise y recién ahí confirme cualquier cambio en el sistema.

export type OrigenCosto = "lista" | "web" | "";

export interface AnotacionLocal {
  stockReal: string;
  proveedorIngreso: string;
  origen: OrigenCosto;
  borrar: boolean;
  nota: string;
}

export const ANOTACION_VACIA: AnotacionLocal = {
  stockReal: "",
  proveedorIngreso: "",
  origen: "",
  borrar: false,
  nota: "",
};

export interface FilaRelevamiento {
  id_producto: number;
  nombre: string;
  codigo: string;
  stockSistema: number;
  stockConfirmadoAt: string | null;
  visibleWeb: boolean;
  proveedorSistema: string;
  anotacion: AnotacionLocal;
}

/** Stock real contado: número válido >= 0, o null si todavía no se contó. */
export function numeroStockReal(texto: string): number | null {
  const t = texto.trim().replace(",", ".");
  if (t === "") return null;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/** Regla del objetivo: BORRARLO solo se puede marcar con stock real 0. */
export function puedeMarcarBorrar(a: AnotacionLocal): boolean {
  return numeroStockReal(a.stockReal) === 0;
}

/** Si el stock real deja de ser 0, la marca de borrar se cae sola. */
export function normalizarAnotacion(a: AnotacionLocal): AnotacionLocal {
  return puedeMarcarBorrar(a) ? a : { ...a, borrar: false };
}

export function tieneAnotacion(a: AnotacionLocal): boolean {
  return (
    a.stockReal.trim() !== "" ||
    a.proveedorIngreso.trim() !== "" ||
    a.origen !== "" ||
    a.borrar ||
    a.nota.trim() !== ""
  );
}

/** Stock distinto de 0 -> hace falta el proveedor de ingreso. */
export function faltaProveedorIngreso(f: FilaRelevamiento): boolean {
  const n = numeroStockReal(f.anotacion.stockReal);
  return n !== null && n > 0 && f.anotacion.proveedorIngreso.trim() === "";
}

/** Para buscar el costo hace falta decir si va por lista o por web (salvo que sea para borrar). */
export function faltaOrigen(f: FilaRelevamiento): boolean {
  const a = normalizarAnotacion(f.anotacion);
  return numeroStockReal(a.stockReal) !== null && !a.borrar && a.origen === "";
}

export function estaCompleta(f: FilaRelevamiento): boolean {
  const a = normalizarAnotacion(f.anotacion);
  return numeroStockReal(a.stockReal) !== null && !faltaProveedorIngreso(f) && !faltaOrigen(f);
}

export interface ResumenRelevamiento {
  contados: number;
  aBorrar: number;
  conStock: number;
  sinProveedor: number;
  sinOrigen: number;
  completos: number;
}

export function resumenRelevamiento(filas: FilaRelevamiento[]): ResumenRelevamiento {
  const r: ResumenRelevamiento = {
    contados: 0, aBorrar: 0, conStock: 0, sinProveedor: 0, sinOrigen: 0, completos: 0,
  };
  for (const f of filas) {
    const a = normalizarAnotacion(f.anotacion);
    const n = numeroStockReal(a.stockReal);
    if (n === null) continue;
    r.contados++;
    if (a.borrar) r.aBorrar++;
    if (n > 0) r.conStock++;
    if (faltaProveedorIngreso(f)) r.sinProveedor++;
    if (faltaOrigen(f)) r.sinOrigen++;
    if (estaCompleta(f)) r.completos++;
  }
  return r;
}

/** Solo las filas con algo anotado salen en el resultado. */
export function filasConResultado(filas: FilaRelevamiento[]): FilaRelevamiento[] {
  return filas
    .filter((f) => tieneAnotacion(f.anotacion))
    .map((f) => ({ ...f, anotacion: normalizarAnotacion(f.anotacion) }));
}

const celda = (v: string | number | boolean) => {
  const s = String(v).replace(/"/g, '""');
  return /[";\n]/.test(s) ? `"${s}"` : s;
};

export function filaAObjeto(f: FilaRelevamiento) {
  const a = normalizarAnotacion(f.anotacion);
  return {
    id_producto: f.id_producto,
    nombre: f.nombre,
    codigo: f.codigo,
    stock_sistema: f.stockSistema,
    stock_sistema_confirmado_at: f.stockConfirmadoAt,
    visible_web: f.visibleWeb ? "Sí" : "No",
    proveedor_sistema: f.proveedorSistema,
    stock_real_contado: numeroStockReal(a.stockReal),
    proveedor_ingreso: a.proveedorIngreso.trim(),
    buscar_costo_en: a.origen,
    marcar_para_borrar: a.borrar ? "Sí" : "No",
    nota: a.nota.trim(),
    completo: estaCompleta(f) ? "Sí" : "No",
  };
}

export function relevamientoACSV(filas: FilaRelevamiento[]): string {
  const filasRes = filasConResultado(filas).map(filaAObjeto);
  const cols = Object.keys(filasRes[0] ?? filaAObjeto(filas[0] ?? ({} as FilaRelevamiento)));
  const lineas = [
    cols.join(";"),
    ...filasRes.map((o) => cols.map((c) => celda(String((o as Record<string, unknown>)[c] ?? ""))).join(";")),
  ];
  return "\uFEFF" + lineas.join("\r\n");
}

export function relevamientoATexto(filas: FilaRelevamiento[]): string {
  const res = filasConResultado(filas);
  const r = resumenRelevamiento(res);
  const lineas = [
    "RELEVAMIENTO LOCAL (solo información, nada confirmado en el sistema)",
    `Contados: ${r.contados} · A borrar (stock real 0): ${r.aBorrar} · Con stock: ${r.conStock} · Completos: ${r.completos}`,
    "",
  ];
  for (const f of res) {
    const o = filaAObjeto(f);
    lineas.push(
      `• ${o.nombre}${o.codigo ? ` (${o.codigo})` : ""}` +
      ` — stock real: ${o.stock_real_contado ?? "sin contar"}` +
      (o.stock_sistema !== o.stock_real_contado ? ` (sistema: ${o.stock_sistema})` : "") +
      (o.proveedor_ingreso ? ` — ingreso: ${o.proveedor_ingreso}` : "") +
      (o.buscar_costo_en ? ` — costo en: ${o.buscar_costo_en}` : "") +
      (o.marcar_para_borrar === "Sí" ? " — ⚠ MARCAR PARA BORRAR" : "") +
      (o.nota ? ` — nota: ${o.nota}` : "")
    );
  }
  return lineas.join("\n");
}
