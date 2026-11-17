"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { supabaseBrowser } from "@/lib/supabase/client";
import { mensajeError } from "@/lib/mensaje-error";

type Fila = {
  id_comprobante: number; fecha_carga: string; fecha_comprobante: string; tipo_comprobante: string; numero_comprobante: string;
  proveedor: string; subtotal: number; total_iva: number; perc_iibb: number; perc_iva: number; total_percepciones: number;
  total_comprobante: number; estado: string; nota_revision: string | null; imagen_path: string | null; id_archivo_drive: string | null;
  cuenta_aplicada: boolean; imputa_stock: boolean; descuento: number; items: number; items_ingresados: number; ultima_modificacion: string;
};

const money = (n: number) => Number(n || 0).toLocaleString("es-AR", { style: "currency", currency: "ARS" });
const num = (n: number) => Number(n || 0).toLocaleString("es-AR", { maximumFractionDigits: 2 });
const f = (d: string) => new Date(d).toLocaleDateString("es-AR");
const th = "p-2 text-left text-xs font-semibold text-muted whitespace-nowrap";
const thr = "p-2 text-right text-xs font-semibold text-muted whitespace-nowrap";
const td = "p-2 text-sm";
const tdr = "p-2 text-sm text-right font-mono whitespace-nowrap";

export default function ListaComprobantes() {
  const sb = useMemo(() => supabaseBrowser(), []);
  const [filas, setFilas] = useState<Fila[]>([]);
  const [q, setQ] = useState("");
  const [estado, setEstado] = useState("");
  const [msg, setMsg] = useState("");
  const [cargando, setCargando] = useState(true);

  useEffect(() => {
    let vigente = true;
    sb.from("v_comprobantes_lista").select("*")
      .order("fecha_comprobante", { ascending: false }).order("id_comprobante", { ascending: false }).limit(1000)
      .then((r) => {
        if (!vigente) return;
        setCargando(false);
        if (r.error) return setMsg(mensajeError(r.error));
        setFilas(((r.data ?? []) as unknown as Record<string, unknown>[]).map((x) => ({
          ...x,
          subtotal: Number(x.subtotal), total_iva: Number(x.total_iva), perc_iibb: Number(x.perc_iibb), perc_iva: Number(x.perc_iva),
          total_percepciones: Number(x.total_percepciones), total_comprobante: Number(x.total_comprobante),
          descuento: Number(x.descuento), items: Number(x.items), items_ingresados: Number(x.items_ingresados),
        })) as unknown as Fila[]);
      });
    return () => { vigente = false; };
  }, [sb]);

  const visibles = filas.filter((x) => {
    if (estado && x.estado !== estado) return false;
    const t = q.trim().toLowerCase();
    if (!t) return true;
    return x.proveedor.toLowerCase().includes(t) || x.numero_comprobante.toLowerCase().includes(t);
  });

  const exportar = () => {
    const cab = ["ID", "Fecha carga", "Fecha comprobante", "Tipo", "Numero", "Proveedor", "Descuento", "Subtotal", "IVA", "P.IIBB", "P.IVA", "Total", "Cuenta", "Stock", "Costo", "Notas", "Imagen", "Ultima modificacion"];
    const lineas = visibles.map((x) => [
      x.id_comprobante, f(x.fecha_carga), x.fecha_comprobante, x.tipo_comprobante, x.numero_comprobante, x.proveedor,
      num(x.descuento), num(x.subtotal), num(x.total_iva), num(x.perc_iibb), num(x.perc_iva), num(x.total_comprobante),
      x.cuenta_aplicada ? "Aplicada" : "Pendiente",
      x.imputa_stock ? `${x.items_ingresados}/${x.items}` : "No imputa",
      "Ver", x.nota_revision ?? "", x.imagen_path ?? x.id_archivo_drive ?? "", f(x.ultima_modificacion),
    ]);
    const csv = [cab, ...lineas].map((l) => l.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(";")).join("\n");
    const url = URL.createObjectURL(new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url; a.download = `comprobantes-${new Date().toISOString().slice(0, 10)}.csv`; a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar proveedor o numero…"
          className="min-w-0 flex-1 rounded-md border border-line bg-panel px-3 py-2 text-sm" />
        <select value={estado} onChange={(e) => setEstado(e.target.value)} className="rounded-md border border-line bg-panel px-2 py-2 text-sm">
          <option value="">Todos los estados</option>
          {["BORRADOR", "CARGADO", "REVISAR", "APROBADO", "RECHAZADO"].map((e) => <option key={e} value={e}>{e}</option>)}
        </select>
        <button type="button" onClick={exportar} className="rounded-md border border-line bg-panel px-3 py-2 text-sm hover:bg-hover">Exportar CSV ({visibles.length})</button>
      </div>
      {msg && <p className="text-sm text-red-600">{msg}</p>}
      {cargando ? <p className="text-sm text-muted">Cargando…</p> : (
        <div className="overflow-x-auto rounded-lg border border-line bg-panel">
          <table className="w-full text-sm">
            <thead className="border-b border-line">
              <tr>
                <th className={th}>ID</th><th className={th}>Fecha</th><th className={th}>Fecha comp.</th><th className={th}>Tipo</th><th className={th}>Numero</th>
                <th className={th}>Proveedor</th><th className={thr}>Descuento</th><th className={thr}>Subtotal</th><th className={thr}>IVA</th>
                <th className={thr}>P.IIBB</th><th className={thr}>P.IVA</th><th className={thr}>Total</th>
                <th className={th}>Cuenta</th><th className={th}>Stock</th><th className={th}>Notas</th><th className={th}>Imagen</th>
                <th className={th}>Ult. mod.</th><th className={th}>Accion</th>
              </tr>
            </thead>
            <tbody>
              {visibles.map((x) => (
                <tr key={x.id_comprobante} className="border-t border-line hover:bg-hover">
                  <td className={`${td} font-mono`}>{x.id_comprobante}</td>
                  <td className={`${td} whitespace-nowrap`}>{f(x.fecha_carga)}</td>
                  <td className={`${td} whitespace-nowrap`}>{f(x.fecha_comprobante)}</td>
                  <td className={td}>{x.tipo_comprobante.replace(/_/g, " ")}</td>
                  <td className={`${td} font-mono`}>{x.numero_comprobante}</td>
                  <td className={td}>{x.proveedor}</td>
                  <td className={tdr}>{x.descuento > 0 ? money(x.descuento) : "—"}</td>
                  <td className={tdr}>{money(x.subtotal)}</td>
                  <td className={tdr}>{money(x.total_iva)}</td>
                  <td className={tdr}>{x.perc_iibb > 0 ? money(x.perc_iibb) : "—"}</td>
                  <td className={tdr}>{x.perc_iva > 0 ? money(x.perc_iva) : "—"}</td>
                  <td className={`${tdr} font-semibold`}>{money(x.total_comprobante)}</td>
                  <td className={td}>{x.cuenta_aplicada ? <span className="text-green-600">Aplicada</span> : <span className="text-muted">Pendiente</span>}</td>
                  <td className={td}>
                    {x.imputa_stock
                      ? <span className={x.items_ingresados >= x.items ? "text-green-600" : "text-accent"}>{x.items_ingresados}/{x.items}</span>
                      : <span className="text-muted">No imputa</span>}
                  </td>
                  <td className={`${td} max-w-48 truncate`} title={x.nota_revision ?? ""}>{x.nota_revision ?? "—"}</td>
                  <td className={td}>
                    {x.imagen_path ? <span className="text-green-600">Foto</span> : x.id_archivo_drive ? <span className="text-muted">Drive</span> : "—"}
                  </td>
                  <td className={`${td} whitespace-nowrap`}>{f(x.ultima_modificacion)}</td>
                  <td className={`${td} whitespace-nowrap`}><Link className="underline" href={`/panel/ingreso/revision/${x.id_comprobante}`}>Abrir</Link></td>
                </tr>
              ))}
              {visibles.length === 0 && <tr><td className={td} colSpan={18}>No hay comprobantes con ese filtro.</td></tr>}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
