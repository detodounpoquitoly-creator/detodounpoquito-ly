"use client";

import { useEffect, useMemo, useState } from "react";

// Página pública del catálogo por token: la comparte el panel y la abre el CLIENTE
// (lista publico o reventa) para armar su pedido offline.
type Prod = {
  id: number; nombre: string; marca: string | null; img: string | null;
  fraccion: boolean; tipo: string | null; disponible: boolean;
  precio: number; antes: number | null;
};
type Catalogo = {
  secciones: { key: string; nombre: string; icono?: string }[];
  titulo: string; texto: string; lista: string; vence_en: string;
  wa: string; medios: { id_medio: number; nombre: string }[]; productos: Prod[];
};

const money = (n: number) => n.toLocaleString("es-AR", { style: "currency", currency: "ARS" });

function deviceId(): string {
  try {
    let d = localStorage.getItem("dtup-cat-device");
    if (!d) { d = crypto.randomUUID(); localStorage.setItem("dtup-cat-device", d); }
    return d;
  } catch { return "anon"; }
}

export default function CatalogoPage({ params }: { params: Promise<{ token: string }> }) {
  const [token, setToken] = useState("");
  const [data, setData] = useState<Catalogo | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [cant, setCant] = useState<Record<number, number>>({});
  const [nombre, setNombre] = useState("");
  const [telefono, setTelefono] = useState("");
  const [nota, setNota] = useState("");
  const [medio, setMedio] = useState<number | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [ok, setOk] = useState<number | null>(null);

  useEffect(() => {
    (async () => {
      const t = (await params).token;
      setToken(t);
      try {
        const r = await fetch(`/api/catalogo/${t}`, { headers: { "x-device": deviceId() } });
        const j = await r.json();
        if (!r.ok) setErr(j.error ?? "No se pudo abrir el catálogo.");
        else setData(j);
      } catch { setErr("No se pudo abrir el catálogo."); }
    })();
  }, [params]);

  const total = useMemo(
    () => (data?.productos ?? []).reduce((a, p) => a + (cant[p.id] ?? 0) * p.precio, 0),
    [data, cant]
  );

  const nombreSeccion = (key: string) =>
    data?.secciones.find((s) => s.key === key)?.nombre ?? key;

  async function enviarPedido() {
    if (!data) return;
    setEnviando(true); setErr(null);
    const items = Object.entries(cant).filter(([, c]) => c > 0).map(([id, c]) => ({ id_producto: Number(id), cantidad: c }));
    try {
      const r = await fetch(`/api/catalogo/${token}/pedido`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-device": deviceId() },
        body: JSON.stringify({ items, id_medio: medio, nombre, telefono, nota }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? `Error ${r.status}`);
      setOk(j.id_venta);
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
    finally { setEnviando(false); }
  }

  if (err) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-bg px-4 text-fg">
        <div className="max-w-md space-y-3 rounded-xl border border-line bg-panel p-6 text-center">
          <p className="text-lg font-semibold">{err}</p>
          {/\bya se abrió\b/i.test(err) && <p className="text-sm text-muted">Pedí un catálogo nuevo por WhatsApp.</p>}
        </div>
      </div>
    );
  }
  if (ok != null) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-bg px-4 text-fg">
        <div className="max-w-md space-y-3 rounded-xl border border-line bg-panel p-6 text-center">
          <p className="text-2xl">✅</p>
          <p className="text-lg font-semibold">¡Tu pedido quedó registrado!</p>
          <p className="text-sm text-muted">Número de pedido: <b>{ok}</b>. Te vamos a contactar para coordinar la entrega.</p>
        </div>
      </div>
    );
  }
  if (!data) {
    return <div className="flex min-h-screen items-center justify-center bg-bg text-muted"><p>Cargando catálogo…</p></div>;
  }

  const sumar = (id: number, delta: number) =>
    setCant((c) => ({ ...c, [id]: Math.max(0, (c[id] ?? 0) + delta) }));

  return (
    <div className="min-h-screen bg-bg text-fg">
      <header className="sticky top-0 z-10 border-b border-line bg-panel px-4 py-3">
        <h1 className="text-base font-bold">{data.titulo}</h1>
        <p className="text-xs text-muted">{data.texto}</p>
      </header>

      <main className="mx-auto max-w-3xl space-y-6 px-4 py-5">
        {(data.productos ?? []).length === 0 && (
          <p className="rounded-lg border border-line bg-panel p-4 text-sm text-muted">Este catálogo no tiene productos disponibles todavía.</p>
        )}
        {(() => {
          // Agrupa por seccion usando la key que trae el producto via seccionDe (strings de la API).
          const grupos = new Map<string, Prod[]>();
          for (const p of data.productos) {
            const key = (p as Prod & { seccion?: string }).seccion ?? "";
            if (!grupos.has(key)) grupos.set(key, []);
            grupos.get(key)!.push(p);
          }
          return [...grupos.entries()].map(([key, prods]) => (
            <section key={key}>
              <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">{nombreSeccion(key)}</h2>
              <ul className="space-y-2">
                {prods.map((p) => {
                  const c = cant[p.id] ?? 0;
                  return (
                    <li key={p.id} className="flex items-center gap-3 rounded-xl border border-line bg-panel p-3">
                      {p.img
                        ? <img src={p.img} alt="" className="size-14 shrink-0 rounded-lg object-contain" />
                        : <span className="grid size-14 shrink-0 place-items-center rounded-lg bg-hover text-xl opacity-60">📦</span>}
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold">{p.nombre}</p>
                        <p className="text-xs text-muted">{p.marca ?? ""}{p.fraccion && p.tipo ? ` · x ${p.tipo}` : ""}</p>
                        <p className="mt-0.5 text-sm font-bold">
                          {p.antes ? <span className="mr-2 text-xs font-normal line-through text-muted">{money(p.antes)}</span> : null}
                          {money(p.precio)}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button type="button" onClick={() => sumar(p.id, -1)} aria-label="Quitar uno"
                          className="grid size-8 place-items-center rounded-lg border border-line bg-bg text-lg hover:bg-hover disabled:opacity-40" disabled={c === 0}>−</button>
                        <span className={`w-8 text-center font-mono text-sm ${c === 0 ? "text-muted" : "font-bold"}`}>{c}</span>
                        <button type="button" onClick={() => sumar(p.id, 1)} aria-label="Agregar uno"
                          className="grid size-8 place-items-center rounded-lg border border-line bg-bg text-lg hover:bg-hover">+</button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          ));
        })()}
      </main>

      {/* Pedido */}
      <footer className="sticky bottom-0 border-t border-line bg-panel px-4 py-3">
        <div className="mx-auto max-w-3xl space-y-2">
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted">Total del pedido</span>
            <span className="text-lg font-bold">{money(total)}</span>
          </div>
          <input value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Tu nombre *" aria-label="Tu nombre"
            className="w-full rounded-lg border border-line bg-bg px-3 py-2.5 text-sm outline-none focus:border-accent" />
          <input value={telefono} onChange={(e) => setTelefono(e.target.value)} placeholder="WhatsApp (opcional)" inputMode="tel" aria-label="Tu WhatsApp"
            className="w-full rounded-lg border border-line bg-bg px-3 py-2.5 text-sm outline-none focus:border-accent" />
          <select value={medio ?? ""} onChange={(e) => setMedio(Number(e.target.value))} aria-label="Medio de pago"
            className="w-full rounded-lg border border-line bg-bg px-3 py-2.5 text-sm">
            <option value="">¿Cómo vas a pagar?</option>
            {data.medios.map((m) => <option key={m.id_medio} value={m.id_medio}>{m.nombre}</option>)}
          </select>
          <textarea value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Nota para el vendedor (opcional)" aria-label="Nota"
            className="w-full rounded-lg border border-line bg-bg px-3 py-2.5 text-sm outline-none focus:border-accent" />
          <button type="button" onClick={enviarPedido} disabled={enviando || total === 0 || !nombre.trim()}
            className="w-full rounded-lg bg-accent px-4 py-3 text-sm font-bold text-accent-fg disabled:opacity-40">
            {enviando ? "Enviando…" : "Hacer mi pedido"}
          </button>
          <p className="text-center text-xs text-muted">Al confirmar te contactamos por WhatsApp.</p>
        </div>
      </footer>
    </div>
  );
}
