"use client";
import { useState } from "react";

export type CompCargado = {
  id_comprobante: number;
  tipo_comprobante: string;
  numero_comprobante: string;
  fecha_comprobante: string;
  total_comprobante: string;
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
  if (!comprobantes.length) return null;
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Comprobantes cargados para revisar</h2>
        <span className="text-sm text-muted">{comprobantes.length}</span>
      </div>
      {comprobantes.map((c) => <Fila key={c.id_comprobante} c={c} />)}
    </div>
  );
}
