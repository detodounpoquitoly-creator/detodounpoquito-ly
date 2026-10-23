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
const btnGreen = "rounded-md border border-green-500/40 bg-green-500/10 px-3 py-1.5 text-sm font-medium text-green-700 dark:text-green-400 hover:bg-green-500/20 disabled:opacity-50";

function Fila({
  c,
  onAprobado,
}: {
  c: CompCargado;
  onAprobado: (id: number) => void;
}) {
  const [nota, setNota] = useState(c.nota_revision ?? "");
  const [guardada, setGuardada] = useState(c.nota_revision ?? "");
  const [estadoNota, setEstadoNota] = useState<"" | "guardando" | "ok" | "error">("");
  const [errorNota, setErrorNota] = useState("");
  const [aprobando, setAprobando] = useState(false);
  const [errorAprobar, setErrorAprobar] = useState("");

  const listo = c.sin_vincular === 0;

  async function guardar() {
    setEstadoNota("guardando");
    const r = await fetch("/api/revision/nota", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id_comprobante: c.id_comprobante, nota }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setErrorNota(j.error ?? "Error"); setEstadoNota("error"); return; }
    setGuardada(nota.trim());
    setEstadoNota("ok");
  }

  async function aprobar() {
    setAprobando(true);
    setErrorAprobar("");
    const r = await fetch("/api/revision/aprobar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id_comprobante: c.id_comprobante }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setErrorAprobar(j.error ?? "Error al aprobar"); setAprobando(false); return; }
    onAprobado(c.id_comprobante);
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
            {c.sin_vincular > 0 && (
              <span className="text-amber-600 dark:text-amber-400"> · {c.sin_vincular} sin vincular</span>
            )}
            {listo && (
              <span className="text-green-600 dark:text-green-400"> · todos vinculados ✓</span>
            )}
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
        onChange={(e) => { setNota(e.target.value); setEstadoNota(""); }}
      />

      <div className="flex flex-wrap items-center gap-2">
        <button
          className={btn}
          disabled={estadoNota === "guardando" || nota.trim() === guardada}
          onClick={guardar}
        >
          {estadoNota === "guardando" ? "Guardando…" : "Guardar nota"}
        </button>

        {/* Ir a mapeo filtrado por proveedor */}
        <a
          href={`/panel/mapeo?proveedor=${c.id_proveedor}`}
          className={btn + " inline-block text-center"}
        >
          Ver en mapeo
        </a>

        {/* Aprobar (solo si no hay ítems sin vincular) */}
        {listo && (
          <button className={btnGreen} disabled={aprobando} onClick={aprobar}>
            {aprobando ? "Aprobando…" : "✓ Aprobar"}
          </button>
        )}

        {estadoNota === "ok" && <span className="text-xs text-green-600 dark:text-green-400">✓ Nota guardada</span>}
        {estadoNota === "error" && <span className="text-xs text-red-500">{errorNota}</span>}
        {errorAprobar && <span className="text-xs text-red-500">{errorAprobar}</span>}
      </div>
    </div>
  );
}

export default function ComprobantesCargados({ comprobantes: inicial }: { comprobantes: CompCargado[] }) {
  const [comprobantes, setComprobantes] = useState(inicial);
  const [tipo, setTipo] = useState("");
  const [prov, setProv] = useState("");

  function handleAprobado(id: number) {
    setComprobantes((prev) => prev.filter((c) => c.id_comprobante !== id));
  }

  const tipos = useMemo(() => Array.from(new Set(comprobantes.map((c) => c.tipo_comprobante))).sort(), [comprobantes]);
  const porTipo = useMemo(() => comprobantes.filter((c) => !tipo || c.tipo_comprobante === tipo), [comprobantes, tipo]);
  const provs = useMemo(() => {
    const m = new Map<number, string>();
    porTipo.forEach((c) => m.set(c.id_proveedor, c.razon_social));
    return Array.from(m.entries()).sort((a, b) => a[1].localeCompare(b[1]));
  }, [porTipo]);
  const visibles = useMemo(
    () =>
      porTipo
        .filter((c) => !prov || String(c.id_proveedor) === prov)
        .sort((a, b) => a.fecha_comprobante.localeCompare(b.fecha_comprobante) || a.numero_comprobante.localeCompare(b.numero_comprobante)),
    [porTipo, prov]
  );

  if (!comprobantes.length) return null;

  const listos = comprobantes.filter((c) => c.sin_vincular === 0).length;
  const sel = "rounded-md border border-line bg-panel px-3 py-1.5 text-sm outline-none focus:border-accent";

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Comprobantes cargados para revisar</h2>
        <div className="flex items-center gap-2">
          {listos > 0 && (
            <span className="rounded-full bg-green-500/10 px-2.5 py-0.5 text-xs font-semibold text-green-700 dark:text-green-400">
              {listos} listos para aprobar
            </span>
          )}
          <span className="text-sm text-muted">{visibles.length} de {comprobantes.length}</span>
        </div>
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
      {visibles.map((c) => (
        <Fila key={c.id_comprobante} c={c} onAprobado={handleAprobado} />
      ))}
    </div>
  );
}
