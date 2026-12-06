"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";



export type Proveedor = { id_proveedor: number; razon_social: string };
export type Fila = {
  id_proveedor: number;
  id_comprobante: number; fecha_carga: string; fecha_comprobante: string; tipo_comprobante: string; numero_comprobante: string;
  proveedor: string; subtotal: number; total_iva: number; perc_iibb: number; perc_iva: number; total_percepciones: number;
  total_comprobante: number; estado: string; nota_revision: string | null; imagen_path: string | null; id_archivo_drive: string | null;
  cuenta_aplicada: boolean; imputa_stock: boolean; descuento: number; items: number; items_ingresados: number; ultima_modificacion: string;
};

const money = (n: number) => Number(n || 0).toLocaleString("es-AR", { style: "currency", currency: "ARS" });
const num = (n: number) => Number(n || 0).toLocaleString("es-AR", { maximumFractionDigits: 2 });
// fecha_carga es `date` ("AAAA-MM-DD") y ultima_modificacion es timestamp SIN zona ("AAAA-MM-DDTHH:MM:SS"):
// en los dos casos se arma el texto con el día guardado, sin pasar por Date. new Date() lee lo que no
// tiene zona como hora local, y el servidor (UTC) y el navegador (Argentina) daban días distintos
// en los registros de 00 a 03 h → error de hidratación #418.
const f = (d: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d ?? "");
  const conZona = /(z|[+-]\d\d(:?\d\d)?)$/i.test((d ?? "").slice(10));
  if (m && !conZona) return `${Number(m[3])}/${Number(m[2])}/${m[1]}`;
  return d ? new Date(d).toLocaleDateString("es-AR", { timeZone: "America/Argentina/Buenos_Aires" }) : "—";
};
const th = "p-2 text-left text-xs font-semibold text-muted whitespace-nowrap";
const thr = "p-2 text-right text-xs font-semibold text-muted whitespace-nowrap";
const td = "p-2 text-sm";
const tdr = "p-2 text-sm text-right font-mono whitespace-nowrap";
// Los editables en línea guardan con la misma API que la pantalla del comprobante (solo si no está aprobado).
const celdaEd = "w-24 rounded border border-line bg-panel px-1 py-0.5 text-right font-mono text-sm disabled:opacity-60";

export default function ListaComprobantes({ filas, proveedores, saldos, costos, provInicial }: { filas: Fila[]; proveedores: Proveedor[]; saldos: Record<number, number>; costos: Record<number, string>; provInicial?: number | null }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [estado, setEstado] = useState("");
  // Ly: la vista de proveedor es esta lista filtrada, con el nombre y el saldo como título.
  const [prov, setProv] = useState(provInicial != null ? String(provInicial) : "");
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);

  async function guardar(x: Fila, cambios: Record<string, unknown>, ok: string) {
    if (x.estado === "APROBADO") {
      setMsg({ ok: false, t: `Comprobante ${x.id_comprobante} aprobado: los datos se corrigen desde la grilla de efectos.` });
      return;
    }
    setMsg(null);
    try {
      const res = await fetch(`/api/admin/comprobantes/${x.id_comprobante}/editar`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cambios),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error ?? `Error ${res.status}`);
      setMsg({ ok: true, t: `${x.numero_comprobante}: ${ok}` });
      router.refresh();
    } catch (e) {
      setMsg({ ok: false, t: e instanceof Error ? e.message : String(e) });
    }
  }

  const provSel = prov ? Number(prov) : null;
  const saldoProv = provSel != null ? saldos[provSel] : null;

  const visibles = filas.filter((x) => {
    if (estado && x.estado !== estado) return false;
    if (provSel != null && x.id_proveedor !== provSel) return false;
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
      {msg && <div className={`rounded border p-2 text-sm ${msg.ok ? "border-neutral-500/40 bg-neutral-500/10 text-neutral-700" : "border-neutral-500/40 bg-neutral-500/10 text-neutral-600"}`}>{msg.t}</div>}
      <div className="flex flex-wrap items-center gap-2">
        <select value={prov} onChange={(e) => setProv(e.target.value)} className="rounded-md border border-line bg-panel px-2 py-2 text-sm" aria-label="Filtrar por proveedor">
          <option value="">Todos los proveedores</option>
          {proveedores.map((p) => <option key={p.id_proveedor} value={p.id_proveedor}>{p.razon_social}</option>)}
        </select>
        {provSel != null && saldoProv != null && (
          <span className="rounded-md border border-line bg-hover px-3 py-2 text-sm font-semibold">
            {proveedores.find((p) => p.id_proveedor === provSel)?.razon_social} — Saldo: {money(saldoProv)}
          </span>
        )}
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar proveedor o numero…"
          className="min-w-0 flex-1 rounded-md border border-line bg-panel px-3 py-2 text-sm" />
        <select value={estado} onChange={(e) => setEstado(e.target.value)} className="rounded-md border border-line bg-panel px-2 py-2 text-sm">
          <option value="">Todos los estados</option>
          {["BORRADOR", "CARGADO", "REVISAR", "APROBADO", "RECHAZADO"].map((e) => <option key={e} value={e}>{e}</option>)}
        </select>
        <button type="button" onClick={exportar} className="rounded-md border border-line bg-panel px-3 py-2 text-sm hover:bg-hover">Exportar CSV ({visibles.length})</button>
      </div>
        <div className="overflow-x-auto rounded-lg border border-line bg-panel">
          <table className="w-full text-sm">
            <thead className="border-b border-line">
              <tr>
                <th className={th}>ID</th><th className={th}>Fecha</th><th className={th}>Fecha comp.</th><th className={th}>Tipo</th><th className={th}>Numero</th>
                <th className={th}>Proveedor</th><th className={thr}>Descuento</th><th className={thr}>Subtotal</th><th className={thr}>IVA</th>
                <th className={thr}>Perc. IIBB</th><th className={thr}>Perc. IVA</th><th className={thr}>Total</th>
                <th className={th}>Cuenta</th><th className={th}>Stock</th><th className={th}>Costo</th><th className={th}>Nota</th><th className={th}>Imagen</th>
                <th className={th}>Ult. mod.</th><th className={th}>Accion</th>
              </tr>
            </thead>
            <tbody>
              {visibles.map((x) => (
                <tr key={x.id_comprobante} className="border-t border-line hover:bg-hover">
                  <td className={`${td} font-mono`} title="ID del sistema (no se edita)">{x.id_comprobante}</td>
                  <td className={`${td} whitespace-nowrap`}>{f(x.fecha_carga)}</td>
                  <td className={`${td} whitespace-nowrap`}>
                    <input type="date" defaultValue={x.fecha_comprobante} disabled={x.estado === "APROBADO"} aria-label={`Fecha comprobante de ${x.numero_comprobante}`} className="rounded border border-line bg-panel px-1 py-0.5 text-sm disabled:opacity-60" onBlur={(e) => { if (e.target.value && e.target.value !== x.fecha_comprobante) guardar(x, { fecha_comprobante: e.target.value }, "fecha actualizada"); }} />
                  </td>
                  <td className={td}>
                    <input defaultValue={x.tipo_comprobante.replace(/_/g, " ")} disabled={x.estado === "APROBADO"} aria-label={`Tipo de ${x.numero_comprobante}`} className="w-24 rounded border border-line bg-panel px-1 py-0.5 text-sm disabled:opacity-60" onBlur={(e) => { const v = e.target.value.trim().toUpperCase().replace(/\s+/g, "_"); if (v && v !== x.tipo_comprobante) guardar(x, { tipo_comprobante: v }, "tipo actualizado"); }} />
                  </td>
                  <td className={`${td} font-mono`}>{x.numero_comprobante}</td>
                  <td className={td}>
                    <select defaultValue={x.id_proveedor} disabled={x.estado === "APROBADO"} aria-label={`Proveedor de ${x.numero_comprobante}`} className="w-40 max-w-48 truncate rounded border border-line bg-panel px-1 py-0.5 text-sm disabled:opacity-60" onChange={(e) => { const idp = Number(e.target.value); if (idp !== x.id_proveedor) guardar(x, { id_proveedor: idp }, "proveedor actualizado"); }}>
                      {!proveedores.some((p) => p.id_proveedor === x.id_proveedor) && <option value={x.id_proveedor}>{x.proveedor}</option>}
                      {proveedores.map((p) => <option key={p.id_proveedor} value={p.id_proveedor}>{p.razon_social}</option>)}
                    </select>
                  </td>
                  <td className={tdr}>{x.descuento > 0 ? money(x.descuento) : "—"}</td>
                  <td className={tdr}>
                    <input type="number" step="any" defaultValue={x.subtotal} disabled={x.estado === "APROBADO"} aria-label={`Subtotal de ${x.numero_comprobante}`} className={celdaEd} onBlur={(e) => { const v = Number(e.target.value); if (Number.isFinite(v) && v !== x.subtotal) guardar(x, { subtotal: v }, "subtotal actualizado"); }} />
                  </td>
                  <td className={tdr}>
                    <input type="number" step="any" defaultValue={x.total_iva} disabled={x.estado === "APROBADO"} aria-label={`IVA de ${x.numero_comprobante}`} className={celdaEd} onBlur={(e) => { const v = Number(e.target.value); if (Number.isFinite(v) && v !== x.total_iva) guardar(x, { total_iva: v }, "IVA actualizado"); }} />
                  </td>
                  <td className={tdr}>
                    <input type="number" step="any" defaultValue={x.perc_iibb} disabled={x.estado === "APROBADO"} aria-label={`Perc. IIBB de ${x.numero_comprobante}`} className={celdaEd} onBlur={(e) => { const v = Number(e.target.value); if (Number.isFinite(v) && v !== x.perc_iibb) guardar(x, { perc_iibb: v }, "Perc. IIBB actualizada"); }} />
                  </td>
                  <td className={tdr}>
                    <input type="number" step="any" defaultValue={x.perc_iva} disabled={x.estado === "APROBADO"} aria-label={`Perc. IVA de ${x.numero_comprobante}`} className={celdaEd} onBlur={(e) => { const v = Number(e.target.value); if (Number.isFinite(v) && v !== x.perc_iva) guardar(x, { perc_iva: v }, "Perc. IVA actualizada"); }} />
                  </td>
                  <td className={tdr}>
                    <input type="number" step="any" defaultValue={x.total_comprobante} disabled={x.estado === "APROBADO"} aria-label={`Total de ${x.numero_comprobante}`} className={`${celdaEd} font-semibold`} onBlur={(e) => { const v = Number(e.target.value); if (Number.isFinite(v) && v !== x.total_comprobante) guardar(x, { total_comprobante: v }, "total actualizado"); }} />
                  </td>
                  <td className={td}>{x.cuenta_aplicada ? <span className="text-neutral-600">Aplicada</span> : <span className="text-muted">Pendiente</span>}</td>
                  <td className={td}>
                    {x.imputa_stock
                      ? <span className={x.items_ingresados >= x.items ? "text-neutral-600" : "text-accent"}>{x.items_ingresados}/{x.items}</span>
                      : <span className="text-muted">No imputa</span>}
                  </td>
                  <td className={td}>
                    {costos[x.id_comprobante]
                      ? <span className="text-neutral-600" title={costos[x.id_comprobante]}>Aplicado</span>
                      : <span className="text-muted">—</span>}
                  </td>
                  <td className={td}>
                    <input defaultValue={x.nota_revision ?? ""} disabled={x.estado === "APROBADO"} aria-label={`Nota de ${x.numero_comprobante}`} placeholder="Nota" className="w-32 rounded border border-line bg-panel px-1 py-0.5 text-sm disabled:opacity-60" onBlur={(e) => { if (e.target.value !== (x.nota_revision ?? "")) guardar(x, { nota_revision: e.target.value }, "nota guardada"); }} />
                  </td>
                  <td className={`${td} max-w-40 truncate font-mono text-xs`} title={x.imagen_path ?? "Sin imagen"}>{x.imagen_path ?? "—"}</td>
                  <td className={`${td} whitespace-nowrap`}>{f(x.ultima_modificacion)}</td>
                  <td className={`${td} whitespace-nowrap`}><Link className="underline" href={`/panel/ingreso/comprobantes/${x.id_comprobante}`}>Abrir</Link></td>
                </tr>
              ))}
              {visibles.length === 0 && <tr><td className={td} colSpan={19}>No hay comprobantes con ese filtro.</td></tr>}
            </tbody>
          </table>
        </div>
    </div>
  );
}
