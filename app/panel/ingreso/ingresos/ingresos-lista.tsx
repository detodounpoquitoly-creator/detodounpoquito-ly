"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

export type FilaIngreso = {
  id_item: number;
  id_comprobante: number;
  numero: string;
  fecha: string;
  fecha_comprobante: string;
  proveedor: string;
  producto: string | null;
  descripcion: string;
  id_producto: number | null;
  cantidad: number;
  costo_unitario: number;
  descuento_pct: number;
  importe: number;
  iva_pct: number;
  iva: number;
  perc_iibb: number;
  perc_iva: number;
  total: number;
  stock_ingresado: number | string | null;
  stock_resultante: number | string | null;
  costo_actual: number | null;
  comparacion: "Mayor" | "Menor" | "Igual" | null;
  sentido: "Suma" | "Resta";
};

const money = (n: number) => n.toLocaleString("es-AR", { style: "currency", currency: "ARS" });
const num = (n: number) => n.toLocaleString("es-AR", { maximumFractionDigits: 2 });
const fecha = (f: string) => new Date(f + "T12:00").toLocaleDateString("es-AR");
const th = "p-2 text-left text-xs font-semibold text-muted whitespace-nowrap";
const thr = "p-2 text-right text-xs font-semibold text-muted whitespace-nowrap";
const td = "p-2 text-sm";
const tdr = "p-2 text-sm text-right font-mono whitespace-nowrap";
const BTN = "rounded-md border border-line bg-panel px-2.5 py-1 text-xs hover:bg-hover disabled:cursor-not-allowed disabled:opacity-40";

export default function IngresosLista({ filas }: { filas: FilaIngreso[] }) {
  const router = useRouter();
  const [ocupado, setOcupado] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");

  const visibles = filas.filter((f) => {
    const t = q.trim().toLowerCase();
    if (!t) return true;
    return (f.producto ?? f.descripcion).toLowerCase().includes(t) || f.proveedor.toLowerCase().includes(t) || f.numero.toLowerCase().includes(t);
  });

  async function actualizar(f: FilaIngreso) {
    if (f.id_producto == null) return;
    const nombre = f.producto ?? `producto ${f.id_producto}`;
    if (!window.confirm(`¿Actualizar el costo de ${nombre} a ${money(f.costo_unitario)}?`)) return;
    setOcupado(f.id_item); setError(null);
    try {
      const res = await fetch(`/api/admin/comprobantes/${f.id_comprobante}/costos`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id_item: f.id_item, nuevo_precio: f.costo_unitario }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? `Error ${res.status}`);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error al actualizar el costo");
    } finally {
      setOcupado(null);
    }
  }

  async function descartar(f: FilaIngreso) {
    if (!window.confirm("¿Descartar este ítem? También se descartan sus duplicados del mismo proveedor sin vincular.")) return;
    setOcupado(f.id_item); setError(null);
    try {
      const res = await fetch("/api/mapeo/descartar", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id_item: f.id_item }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? `Error ${res.status}`);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error al descartar");
    } finally {
      setOcupado(null);
    }
  }

  function exportar() {
    const cab = ["Fecha", "Fecha comprobante", "Numero", "Proveedor", "Producto", "Cantidad", "Costo", "Desc. %", "Subtotal", "IVA %", "IVA $", "Perc. IIBB", "Perc. IVA", "Total", "Stock", "Costo actual", "Resultado"];
    const lineas = visibles.map((f) => [
      fecha(f.fecha), f.fecha_comprobante, f.numero, f.proveedor, f.producto ?? f.descripcion,
      num(f.cantidad), num(f.costo_unitario), num(f.descuento_pct), num(f.importe), num(f.iva_pct),
      num(f.iva), num(f.perc_iibb), num(f.perc_iva), num(f.total),
      f.stock_ingresado == null ? "" : `+${num(Number(f.stock_ingresado))}` + (f.stock_resultante == null ? "" : ` → ${num(Number(f.stock_resultante))}`),
      f.costo_actual == null ? "" : num(f.costo_actual),
      f.comparacion ?? "",
    ]);
    const csv = [cab, ...lineas].map((l) => l.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(";")).join("\n");
    const url = URL.createObjectURL(new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url; a.download = `ingresos-${new Date().toISOString().slice(0, 10)}.csv`; a.click();
    URL.revokeObjectURL(url);
  }

  if (filas.length === 0) return <p className="text-sm text-muted">No hay ingresos de Suma o Resta.</p>;

  return (
    <div className="space-y-3">
      {error && <div className="rounded border border-red-500/40 bg-red-500/10 p-2 text-sm text-red-600">{error}</div>}
      <div className="flex flex-wrap items-center gap-2">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar producto, proveedor o número…"
          className="min-w-0 flex-1 rounded-md border border-line bg-panel px-3 py-2 text-sm" />
        <button type="button" onClick={exportar} className={BTN}>Exportar CSV ({visibles.length})</button>
      </div>
      <div className="overflow-x-auto rounded-lg border border-line bg-panel">
        <table className="w-full text-sm">
          <thead className="border-b border-line">
            <tr>
              <th className={th}>Fecha</th>
              <th className={th}>Fecha comprobante</th>
              <th className={th}>Nº</th>
              <th className={th}>Proveedor</th>
              <th className={th}>Producto</th>
              <th className={thr}>Cantidad</th>
              <th className={thr}>Costo</th>
              <th className={thr}>Desc. %</th>
              <th className={thr}>Subtotal</th>
              <th className={thr}>IVA %</th>
              <th className={thr}>IVA $</th>
              <th className={thr}>Perc. IIBB</th>
              <th className={thr}>Perc. IVA</th>
              <th className={thr}>Total</th>
              <th className={thr}>Stock</th>
              <th className={th}>Costo actual</th>
              <th className={th}>Resultado</th>
              <th className={th}>Acción</th>
            </tr>
          </thead>
          <tbody>
            {visibles.map((f) => {
              const puedeActualizar = (f.comparacion === "Mayor" || f.comparacion === "Menor") && f.id_producto != null;
              const motivoNoActualizar =
                f.id_producto == null ? "Ítem sin producto vinculado"
                : f.comparacion === "Igual" ? "El costo ya coincide"
                : f.comparacion == null ? "El producto no tiene costo cargado"
                : "";
              return (
                <tr key={f.id_item} className="border-t border-line hover:bg-hover">
                  <td className={`${td} whitespace-nowrap`}>{fecha(f.fecha)}</td>
                  <td className={`${td} whitespace-nowrap`}>{fecha(f.fecha_comprobante)}</td>
                  <td className={`${td} whitespace-nowrap font-mono text-xs`}>{f.numero}</td>
                  <td className={td}>{f.proveedor}</td>
                  <td className={td}>{f.producto ?? <span className="text-muted">{f.descripcion} <em>(sin vincular)</em></span>}</td>
                  <td className={tdr}>{num(f.cantidad)}</td>
                  <td className={tdr}>{money(f.costo_unitario)}</td>
                  <td className={tdr}>{f.descuento_pct ? num(f.descuento_pct) : "—"}</td>
                  <td className={tdr}>{money(f.importe)}</td>
                  <td className={tdr}>{num(f.iva_pct)}</td>
                  <td className={tdr}>{money(f.iva)}</td>
                  <td className={tdr}>{f.perc_iibb ? money(f.perc_iibb) : "—"}</td>
                  <td className={tdr}>{f.perc_iva ? money(f.perc_iva) : "—"}</td>
                  <td className={`${tdr} font-semibold`}>{money(f.total)}</td>
                  <td className={tdr}>
                    {f.stock_ingresado == null ? <span className="text-muted">—</span> : `+${num(Number(f.stock_ingresado))}`}
                    {f.stock_resultante == null ? <span className="block text-xs text-muted">pendiente</span> : <span className="block text-xs text-muted">→ {num(Number(f.stock_resultante))}</span>}
                  </td>
                  <td className={`${td} text-right font-mono`}>{f.costo_actual != null ? money(f.costo_actual) : <span className="text-muted">—</span>}</td>
                  <td className={td}>
                    {f.comparacion == null ? <span className="text-muted">—</span> : (
                      <span className={f.comparacion === "Mayor" ? "font-semibold text-red-600" : f.comparacion === "Menor" ? "font-semibold text-green-600" : "text-muted"}>
                        {f.comparacion}
                      </span>
                    )}
                  </td>
                  <td className={`${td} whitespace-nowrap`}>
                    <Link className={`${BTN} mr-2`} href={`/panel/ingreso/revision/${f.id_comprobante}`}>Editar</Link>
                    <button type="button" className={`${BTN} mr-2`} disabled={!puedeActualizar || ocupado === f.id_item}
                      title={puedeActualizar ? "Pasar el costo del producto a este precio" : motivoNoActualizar}
                      onClick={() => actualizar(f)}>Actualizar</button>
                    <button type="button" className={BTN} disabled={ocupado === f.id_item}
                      onClick={() => descartar(f)}>Descartar</button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
