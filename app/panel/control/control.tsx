"use client";
// Modo Control (solo administrador). Muestra solo lo editable + Total Y y precios resultantes (lectura). Sin márgenes.
import { useEffect, useMemo, useState } from "react";
import { ALICUOTAS_IVA } from "@/lib/modos-panel";

type Fila = { id_producto: number; codigo_interno: string; nombre: string; categoria: string; es_fraccion: boolean; cantidad_fraccion: number | null;
  id_producto_padre: number | null; costo_base: number | null; descuento_pct: number | null; iva_pct: number | null; percepcion_pct: number | null;
  retencion_pct: number | null; total_y: number | null; precio_publico: number | null; precio_reventa: number | null; estado: string };
type Campos = { X: string; descPct: string; ivaPct: string; piibbPct: string; pivaPct: string };
type Prev = { total: number; publico: number | null; reventa: number | null };

const n = (v: unknown) => (v == null || v === "" ? 0 : Number(v));
const pesos = (v: number | null) => (v == null ? "—" : v.toLocaleString("es-AR", { style: "currency", currency: "ARS" }));
const campos = (f: Fila): Campos => ({ X: String(n(f.costo_base)), descPct: String(n(f.descuento_pct)),
  ivaPct: String(f.iva_pct == null ? 21 : Number(f.iva_pct)), piibbPct: String(n(f.percepcion_pct)), pivaPct: String(n(f.retencion_pct)) });

export default function Control() {
  const [filas, setFilas] = useState<Fila[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<Fila | null>(null);

  const cargar = () => fetch("/api/control/productos").then(async (r) => { const j = await r.json(); if (!r.ok) setError(j.error); else setFilas(j.filas); });
  useEffect(() => { cargar().catch(() => setError("Sin conexión")); }, []);

  const lista = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (filas ?? []).filter((f) => f.estado === "ACTIVO" || f.estado === undefined)
      .filter((f) => !t || f.nombre.toLowerCase().includes(t) || f.codigo_interno.toLowerCase().includes(t));
  }, [filas, q]);

  if (error) return <p className="p-4 text-red-600">{error}</p>;
  if (!filas) return <p className="p-4 text-muted">Cargando…</p>;

  return (
    <div className="mx-auto max-w-2xl space-y-3 p-3">
      {!sel && (
        <>
          <input className="w-full rounded-xl border border-line bg-panel px-4 py-3" placeholder="Buscar producto" value={q} onChange={(e) => setQ(e.target.value)} />
          <ul className="divide-y divide-line rounded-xl border border-line bg-panel">
            {lista.slice(0, 200).map((f) => (
              <li key={f.id_producto}><button type="button" className="flex w-full items-center justify-between px-4 py-3 text-left" onClick={() => setSel(f)}>
                <span><b>{f.nombre}</b>{f.id_producto_padre ? " (fracción)" : ""}<br /><span className="text-xs text-muted">{f.codigo_interno}</span></span>
                <span className="text-sm">{pesos(f.precio_publico)}</span>
              </button></li>
            ))}
          </ul>
        </>
      )}
      {sel && <Editor key={sel.id_producto} fila={sel} onVolver={() => setSel(null)} onGuardado={() => { cargar(); setSel(null); }} />}
    </div>
  );
}

function Editor({ fila, onVolver, onGuardado }: { fila: Fila; onVolver: () => void; onGuardado: () => void }) {
  const original = campos(fila);
  const [c, setC] = useState<Campos>(original);
  const [prev, setPrev] = useState<Prev | null>(null);
  const [revisando, setRevisando] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const cambio = JSON.stringify(c) !== JSON.stringify(original);
  const set = (k: keyof Campos) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => { setC({ ...c, [k]: e.target.value }); setMsg(null); };

  const body = () => ({ id_producto: fila.id_producto, X: Number(c.X), descPct: Number(c.descPct), ivaPct: Number(c.ivaPct), piibbPct: Number(c.piibbPct), pivaPct: Number(c.pivaPct) });

  useEffect(() => {
    const t = setTimeout(() => {
      fetch("/api/control/costo", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...body(), simular: true }) })
        .then(async (r) => { const j = await r.json(); if (r.ok) setPrev({ total: j.total, publico: j.publico, reventa: j.reventa }); else setMsg(j.error); })
        .catch(() => setMsg("Sin conexión"));
    }, 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [c]);

  async function escribir() {
    const r = await fetch("/api/control/costo", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...body(), confirmado: true }) });
    const j = await r.json();
    if (!r.ok) { setMsg(j.error ?? "No se guardó"); setRevisando(false); return; }
    onGuardado();
  }

  const fila2 = (label: string, input: React.ReactNode) => (
    <label className="flex items-center justify-between gap-3 py-2"><span className="text-sm">{label}</span><span className="w-40">{input}</span></label>
  );
  const numInput = (k: keyof Campos) => <input inputMode="decimal" className="w-full rounded-lg border border-line bg-transparent px-3 py-2 text-right" value={c[k]} onChange={set(k)} />;

  return (
    <section className="space-y-2 rounded-xl border border-line bg-panel p-4">
      <button type="button" className="text-sm text-muted" onClick={onVolver}>← Volver</button>
      <h2 className="text-lg font-semibold">{fila.nombre}</h2>
      <p className="text-xs text-muted">{fila.codigo_interno} · {fila.categoria}{fila.es_fraccion ? ` · fracción ${fila.cantidad_fraccion ?? ""}` : ""}</p>
      <div className="divide-y divide-line">
        {fila2("Costo base limpio (X)", numInput("X"))}
        {fila2("Descuento %", numInput("descPct"))}
        {fila2("IVA", <select className="w-full rounded-lg border border-line bg-transparent px-3 py-2" value={c.ivaPct} onChange={set("ivaPct")}>
          {ALICUOTAS_IVA.map((a) => <option key={a} value={a}>{a === 0 ? "No (0%)" : `${String(a).replace(".", ",")}%`}</option>)}</select>)}
        {fila2("Percepción IIBB %", numInput("piibbPct"))}
        {fila2("Retención IVA %", numInput("pivaPct"))}
      </div>
      <div className="rounded-lg bg-background p-3 text-sm space-y-1">
        <p>Total Y (con impuestos): <b>{pesos(prev?.total ?? fila.total_y)}</b></p>
        <p>Precio público: <b>{pesos(prev?.publico ?? fila.precio_publico)}</b></p>
        <p>Precio reventa: <b>{pesos(prev?.reventa ?? fila.precio_reventa)}</b></p>
      </div>
      {msg && <p className="text-sm text-red-600">{msg}</p>}
      {cambio && !revisando && <button type="button" className="h-12 w-full rounded-xl bg-accent font-semibold text-white" onClick={() => setRevisando(true)}>Revisar cambio</button>}
      {revisando && (
        <div className="rounded-xl border border-line p-3 text-sm space-y-2">
          <p className="font-semibold">Confirmar escritura en la base</p>
          <p>Costo base: {n(original.X)} → <b>{c.X}</b></p>
          <p>Descuento: {original.descPct}% → <b>{c.descPct}%</b> · IVA: {original.ivaPct}% → <b>{c.ivaPct}%</b></p>
          <p>Precio público: {pesos(fila.precio_publico)} → <b>{pesos(prev?.publico ?? null)}</b></p>
          <div className="flex gap-2">
            <button type="button" className="h-11 flex-1 rounded-xl bg-accent font-semibold text-white" onClick={escribir}>Confirmar y escribir</button>
            <button type="button" className="h-11 flex-1 rounded-xl border border-line" onClick={() => setRevisando(false)}>Cancelar</button>
          </div>
        </div>
      )}
    </section>
  );
}
