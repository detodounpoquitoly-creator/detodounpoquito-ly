"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

export type FilaIngreso = {
  id_item: number;
  id_comprobante: number;
  fecha: string;
  proveedor: string;
  producto: string | null;
  descripcion: string;
  id_producto: number | null;
  cantidad: number;
  costo_unitario: number;
  costo_actual: number | null;
  comparacion: "Mayor" | "Menor" | "Igual" | null;
  sentido: "Suma" | "Resta";
};

const money = (n: number) => n.toLocaleString("es-AR", { style: "currency", currency: "ARS" });
const fecha = (f: string) => new Date(f + "T12:00").toLocaleDateString("es-AR");
const th = "p-2 text-left text-xs font-semibold text-muted";
const td = "p-2 text-sm";
const BTN = "rounded-md border border-line bg-panel px-2.5 py-1 text-xs hover:bg-hover disabled:cursor-not-allowed disabled:opacity-40";

export default function IngresosLista({ filas }: { filas: FilaIngreso[] }) {
  const router = useRouter();
  const [ocupado, setOcupado] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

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

  if (filas.length === 0) return <p className="text-sm text-muted">No hay ingresos de Suma o Resta.</p>;

  return (
    <div className="space-y-3">
      {error && <div className="rounded border border-red-500/40 bg-red-500/10 p-2 text-sm text-red-600">{error}</div>}
      <div className="overflow-x-auto rounded-lg border border-line bg-panel">
        <table className="w-full text-sm">
          <thead className="border-b border-line">
            <tr>
              <th className={th}>Fecha</th>
              <th className={th}>Proveedor</th>
              <th className={th}>Producto</th>
              <th className={`${th} text-right`}>Cantidad</th>
              <th className={`${th} text-right`}>Costo unitario</th>
              <th className={th}>Comparación contra el costo actual</th>
              <th className={th}>Acción</th>
            </tr>
          </thead>
          <tbody>
            {filas.map((f) => {
              const puedeActualizar = f.comparacion === "Mayor" && f.id_producto != null;
              const motivoNoActualizar =
                f.id_producto == null ? "Ítem sin producto vinculado"
                : f.comparacion === "Igual" ? "El costo ya coincide"
                : f.comparacion === "Menor" ? 'Baja de costo: confirmala desde Productos (filtro "Costo bajó")'
                : f.comparacion == null ? "El producto no tiene costo cargado"
                : "";
              return (
                <tr key={f.id_item} className="border-t border-line hover:bg-hover">
                  <td className={`${td} whitespace-nowrap`}>{fecha(f.fecha)}</td>
                  <td className={td}>{f.proveedor}</td>
                  <td className={td}>
                    {f.producto ?? <span className="text-muted">{f.descripcion} <em>(sin vincular)</em></span>}
                  </td>
                  <td className={`${td} text-right font-mono`}>{f.cantidad}</td>
                  <td className={`${td} text-right font-mono`}>{money(f.costo_unitario)}</td>
                  <td className={td}>
                    {f.comparacion == null ? (
                      <span className="text-muted">—</span>
                    ) : (
                      <span className={f.comparacion === "Mayor" ? "text-red-600" : f.comparacion === "Menor" ? "text-green-600" : "text-muted"}>
                        {f.comparacion} · actual {money(f.costo_actual ?? 0)}
                      </span>
                    )}
                  </td>
                  <td className={`${td} whitespace-nowrap`}>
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
