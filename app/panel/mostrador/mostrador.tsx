"use client";
// Modo Mostrador: conteo rápido y consulta de precios. Sin costos, impuestos ni márgenes (el servidor no los envía).
import { useEffect, useMemo, useState } from "react";
import { validarConteo } from "@/lib/modos-panel";

type Fila = { id_producto: number; codigo_interno: string; nombre: string; seccion: string | null; stock_actual: number | null;
  id_producto_padre: number | null; cantidad_fraccion: number | null; tipo_fraccion: string | null; precio_publico: number | null; precio_reventa: number | null };

const pesos = (n: number | null) => (n == null ? "—" : n.toLocaleString("es-AR", { style: "currency", currency: "ARS" }));

export default function Mostrador() {
  const [filas, setFilas] = useState<Fila[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");

  useEffect(() => {
    fetch("/api/mostrador/productos").then(async (r) => {
      const j = await r.json();
      if (!r.ok) setError(j.error ?? "Error al cargar");
      else setFilas(j.filas);
    }).catch(() => setError("Sin conexión"));
  }, []);

  const padres = useMemo(() => {
    const term = q.trim().toLowerCase();
    const hijos = new Map<number, Fila[]>();
    for (const f of filas ?? []) if (f.id_producto_padre != null) hijos.set(f.id_producto_padre, [...(hijos.get(f.id_producto_padre) ?? []), f]);
    return (filas ?? []).filter((f) => f.id_producto_padre == null)
      .filter((f) => !term || f.nombre.toLowerCase().includes(term) || f.codigo_interno.toLowerCase().includes(term))
      .map((f) => ({ f, hijos: hijos.get(f.id_producto) ?? [] }));
  }, [filas, q]);

  if (error) return <p className="p-4 text-red-600">{error}</p>;
  if (!filas) return <p className="p-4 text-muted">Cargando…</p>;

  return (
    <div className="mx-auto max-w-md space-y-3 p-3">
      <input className="w-full rounded-xl border border-line bg-panel px-4 py-3 text-base" placeholder="Buscar nombre o código" value={q} onChange={(e) => setQ(e.target.value)} />
      {padres.map(({ f, hijos }) => <Tarjeta key={f.id_producto} fila={f} hijos={hijos} onStock={(id, n) => setFilas((prev) => prev?.map((x) => x.id_producto === id ? { ...x, stock_actual: n } : x) ?? prev)} />)}
    </div>
  );
}

function Tarjeta({ fila, hijos, onStock }: { fila: Fila; hijos: Fila[]; onStock: (id: number, n: number) => void }) {
  const sistema = Number(fila.stock_actual ?? 0);
  const [valor, setValor] = useState(String(sistema));
  const [pidiendo, setPidiendo] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const parsed = validarConteo(valor);
  const nuevo = parsed.ok ? parsed.valor : null;
  const diferencia = nuevo == null ? null : nuevo - sistema;
  const ajustar = (d: number) => { const base = nuevo ?? sistema; setValor(String(Math.max(0, Math.round((base + d) * 100) / 100))); setMsg(null); };

  async function confirmar() {
    if (nuevo == null) return;
    setPidiendo(false);
    const r = await fetch("/api/mostrador/conteo", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id_producto: fila.id_producto, cantidad: nuevo, confirmado: true }) });
    const j = await r.json();
    if (!r.ok) { setMsg(j.error ?? "No se guardó"); return; }
    onStock(fila.id_producto, nuevo);
    setMsg("Conteo confirmado");
  }

  return (
    <article className="rounded-2xl border border-line bg-panel p-4">
      <h2 className="text-lg font-semibold leading-tight">{fila.nombre}</h2>
      <p className="text-xs text-muted">{fila.codigo_interno}{fila.seccion ? ` · ${fila.seccion}` : ""}</p>
      <div className="mt-3 flex items-center justify-between text-sm">
        <span>Sistema: <b>{sistema}</b></span>
        <span>Público <b>{pesos(fila.precio_publico)}</b> · Reventa <b>{pesos(fila.precio_reventa)}</b></span>
      </div>
      <div className="mt-3 flex items-center gap-2">
        <button type="button" className="h-12 w-12 rounded-xl border border-line text-2xl" onClick={() => ajustar(-1)} aria-label="Restar uno">−</button>
        <input inputMode="decimal" className="h-12 flex-1 rounded-xl border border-line bg-transparent text-center text-xl" value={valor} onChange={(e) => { setValor(e.target.value); setMsg(null); }} aria-label="Conteo" />
        <button type="button" className="h-12 w-12 rounded-xl border border-line text-2xl" onClick={() => ajustar(1)} aria-label="Sumar uno">+</button>
      </div>
      <p className={`mt-2 text-sm ${diferencia ? "font-semibold text-amber-600" : "text-muted"}`}>
        {diferencia == null ? "Valor inválido" : diferencia === 0 ? "Sin diferencia" : `Diferencia ${diferencia > 0 ? "+" : ""}${diferencia}`}
      </p>
      {hijos.length > 0 && (
        <ul className="mt-2 space-y-1 text-sm">
          {hijos.map((h) => <li key={h.id_producto} className="flex justify-between"><span>{h.nombre}</span><b>{pesos(h.precio_publico)}</b></li>)}
        </ul>
      )}
      {diferencia !== 0 && diferencia != null && !pidiendo && (
        <button type="button" className="mt-3 h-12 w-full rounded-xl bg-accent font-semibold text-white" onClick={() => setPidiendo(true)}>Confirmar conteo</button>
      )}
      {pidiendo && (
        <div className="mt-3 rounded-xl border border-line p-3 text-sm">
          <p>¿Cambiar stock de <b>{sistema}</b> a <b>{nuevo}</b>?</p>
          <div className="mt-2 flex gap-2">
            <button type="button" className="h-11 flex-1 rounded-xl bg-accent font-semibold text-white" onClick={confirmar}>Sí, confirmar</button>
            <button type="button" className="h-11 flex-1 rounded-xl border border-line" onClick={() => setPidiendo(false)}>Cancelar</button>
          </div>
        </div>
      )}
      {msg && <p className="mt-2 text-sm text-muted">{msg}</p>}
    </article>
  );
}
