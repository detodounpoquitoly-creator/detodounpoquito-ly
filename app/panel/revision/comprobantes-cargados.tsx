"use client";
import { useMemo, useState } from "react";

export type CompCargado = {
  id_comprobante: number;
  tipo_comprobante: string;
  numero_comprobante: string;
  fecha_comprobante: string;
  total_comprobante: string;
  id_proveedor: number;
  estado: string;
  razon_social: string;
  nota_revision: string | null;
  items: number;
  sin_vincular: number;
};

const money = (n: string) =>
  Number(n).toLocaleString("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 });
const btn = "rounded-md border border-line px-3 py-1.5 text-sm hover:bg-hover disabled:opacity-50";

function Fila({ c }: { c: CompCargado }) {
  const [nota, setNota] = useState(c.nota_revision ?? "");
  const [guardada, setGuardada] = useState(c.nota_revision ?? "");
  const [estado, setEstado] = useState<"" | "guardando" | "ok" | "error">("");
  const [error, setError] = useState("");

  async function guardar() {
    setEstado("guardando");
    const r = await fetch("/api/revision/nota", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id_comprobante: c.id_comprobante, nota }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setError(j.error ?? "Error"); setEstado("error"); return; }
    setGuardada(nota.trim());
    setEstado("ok");
  }

  return (
    <div className="rounded-md border border-line bg-panel p-3 space-y-2">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="font-semibold text-sm">{c.razon_social}</p>
          <p className="text-xs text-muted mt-0.5">
            {c.tipo_comprobante} {c.numero_comprobante} · {new Date(c.fecha_comprobante + "T00:00:00").toLocaleDateString("es-AR")}
            {" · "}{c.items} ítem{c.items !== 1 ? "s" : ""}
            {c.estado === "REVISAR" && <span className="text-amber-600 dark:text-amber-400"> · a revisar</span>}
            {c.sin_vincular > 0 && <span className="text-amber-600 dark:text-amber-400"> · {c.sin_vincular} sin vincular</span>}
          </p>
        </div>
        <p className="text-sm font-semibold">{money(c.total_comprobante)}</p>
      </div>
      <textarea
        className="w-full rounded-md border border-line bg-panel px-3 py-2 text-sm outline-none focus:border-accent"
        rows={2}
        maxLength={2000}
        placeholder="Aclaración o solución a realizar con este comprobante…"
        value={nota}
        onChange={(e) => { setNota(e.target.value); setEstado(""); }}
      />
      <div className="flex items-center gap-3">
        <button className={btn} disabled={estado === "guardando" || nota.trim() === guardada} onClick={guardar}>
          {estado === "guardando" ? "Guardando…" : "Guardar nota"}
        </button>
        {estado === "ok" && <span className="text-xs text-green-600 dark:text-green-400">✓ Guardada</span>}
        {estado === "error" && <span className="text-xs text-red-500">{error}</span>}
      </div>
    </div>
  );
}

export default function ComprobantesCargados({ comprobantes }: { comprobantes: CompCargado[] }) {
  const [tipo, setTipo] = useState("");
  const [prov, setProv] = useState("");

  const tipos = useMemo(() => Array.from(new Set(comprobantes.map((c) => c.tipo_comprobante))).sort(), [comprobantes]);
  // Primero se filtra por tipo; los proveedores ofrecidos son los de ese tipo
  const porTipo = useMemo(() => comprobantes.filter((c) => !tipo || c.tipo_comprobante === tipo), [comprobantes, tipo]);
  const provs = useMemo(() => {
    const m = new Map<number, string>();
    porTipo.forEach((c) => m.set(c.id_proveedor, c.razon_social));
    return Array.from(m.entries()).sort((a, b) => a[1].localeCompare(b[1]));
  }, [porTipo]);
  // Siempre ordenados por fecha y número
  const visibles = useMemo(
    () =>
      porTipo
        .filter((c) => !prov || String(c.id_proveedor) === prov)
        .sort((a, b) => a.fecha_comprobante.localeCompare(b.fecha_comprobante) || a.numero_comprobante.localeCompare(b.numero_comprobante)),
    [porTipo, prov]
  );

  if (!comprobantes.length) return null;
  const sel = "rounded-md border border-line bg-panel px-3 py-1.5 text-sm outline-none focus:border-accent";
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Comprobantes cargados para revisar</h2>
        <span className="text-sm text-muted">{visibles.length} de {comprobantes.length}</span>
      </div>
      <div className="flex flex-wrap gap-2">
        <select className={sel} value={tipo} onChange={(e) => { setTipo(e.target.value); setProv(""); }}>
          <option value="">Todos los tipos</option>
          {tipos.map((t) => <option key={t} value={t}>{t.replace(/_/g, " ")}</option>)}
        </select>
        <select className={sel} value={prov} onChange={(e) => setProv(e.target.value)}>
          <option value="">Todos los proveedores</option>
          {provs.map(([id, nombre]) => <option key={id} value={id}>{nombre}</option>)}
        </select>
      </div>
      {visibles.map((c) => <Fila key={c.id_comprobante} c={c} />)}
    </div>
  );
}
