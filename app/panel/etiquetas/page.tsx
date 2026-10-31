"use client";
import { useEffect, useMemo, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { traerTodo } from "@/lib/supabase/todo";

const sb = supabaseBrowser();
type Prod = { id_producto: number; codigo_interno: string; nombre: string; es_fraccion: boolean; tipo_fraccion: string | null; precio_publico: number | null; precio_reventa: number | null };
type Sel = { id: number; nombre: string; copias: number };
type Cfg = { ancho: number; alto: number; letraNombre: number; letraPrecio: number; precio: "publico" | "reventa" };
type Cambio = { id_producto: number; fecha_actualizacion: string };

const CFG0: Cfg = { ancho: 8, alto: 8, letraNombre: 28, letraPrecio: 48, precio: "publico" };
const input = "w-full rounded-md border border-line bg-panel px-3 py-2 text-sm outline-none focus:border-accent";
const btn = "min-h-11 rounded-md border border-line px-4 py-2 text-sm hover:bg-hover";
const plata = (n: number) => "$" + Math.round(n).toLocaleString("es-AR");

export default function EtiquetasPage() {
  const [prods, setProds] = useState<Prod[]>([]);
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<Sel[]>([]);
  const [cfg, setCfg] = useState<Cfg>(CFG0);
  const [cambios, setCambios] = useState<Cambio[]>([]);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    try { const g = localStorage.getItem("etiquetas_cfg"); if (g) setCfg({ ...CFG0, ...JSON.parse(g) }); } catch {}
    traerTodo<Prod>((a, b) => sb.from("panel_productos").select("id_producto,codigo_interno,nombre,es_fraccion,tipo_fraccion,precio_publico,precio_reventa").order("nombre").order("id_producto").range(a, b))
      .then((r) => { if (r.error) setMsg(r.error.message); setProds((r.data ?? []) as Prod[]); });
    // Últimos precios modificados (si el usuario no puede leer precios, la lista queda vacía).
    sb.from("precios").select("id_producto,fecha_actualizacion").not("fecha_actualizacion", "is", null).order("fecha_actualizacion", { ascending: false }).limit(30)
      .then((r) => setCambios((r.data ?? []) as Cambio[]));
  }, []);
  useEffect(() => { try { localStorage.setItem("etiquetas_cfg", JSON.stringify(cfg)); } catch {} }, [cfg]);

  const porId = useMemo(() => new Map(prods.map((p) => [p.id_producto, p])), [prods]);
  const precioDe = (p?: Prod) => Number((cfg.precio === "reventa" ? p?.precio_reventa : p?.precio_publico) ?? 0);
  const etiquetaDe = (p: Prod) => p.nombre + (p.es_fraccion && p.tipo_fraccion && !p.nombre.toLowerCase().includes(p.tipo_fraccion.toLowerCase()) ? ` x ${p.tipo_fraccion}` : "");
  const resultados = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return [];
    return prods.filter((p) => [p.nombre, p.codigo_interno].join(" ").toLowerCase().includes(t)).slice(0, 40);
  }, [prods, q]);

  const agregar = (p: Prod) => setSel((s) => (s.some((x) => x.id === p.id_producto) ? s : [...s, { id: p.id_producto, nombre: etiquetaDe(p), copias: 1 }]));
  const cambiar = (id: number, c: Partial<Sel>) => setSel((s) => s.map((x) => (x.id === id ? { ...x, ...c } : x)));
  const num = (k: keyof Cfg) => (e: React.ChangeEvent<HTMLInputElement>) => setCfg((c) => ({ ...c, [k]: Math.max(0, Number(e.target.value)) }));

  async function generar() {
    if (!sel.length) return setMsg("Elegí al menos un producto.");
    const { jsPDF } = await import("jspdf");
    const W = cfg.ancho * 10, H = cfg.alto * 10; // mm
    const pdf = new jsPDF({ unit: "mm", format: [W, H], orientation: W > H ? "landscape" : "portrait" });
    let primera = true;
    for (const s of sel) {
      const precio = precioDe(porId.get(s.id));
      for (let c = 0; c < Math.max(1, s.copias); c++) {
        if (!primera) pdf.addPage([W, H], W > H ? "landscape" : "portrait");
        primera = false;
        const margen = 3, util = W - margen * 2;
        let fn = cfg.letraNombre, fp = cfg.letraPrecio, lineas: string[] = [];
        // Achica la letra hasta que nombre + precio entren en el alto de la etiqueta.
        for (let i = 0; i < 40; i++) {
          pdf.setFont("helvetica", "bold"); pdf.setFontSize(fn);
          lineas = pdf.splitTextToSize(s.nombre, util) as string[];
          const hn = lineas.length * fn * 0.3528 * 1.15, hp = fp * 0.3528;
          pdf.setFontSize(fp);
          if (hn + hp + 4 <= H - margen * 2 && pdf.getTextWidth(plata(precio)) <= util) break;
          fn *= 0.95; fp *= 0.95;
        }
        pdf.setFontSize(fn);
        const hn = lineas.length * fn * 0.3528 * 1.15, hp = fp * 0.3528;
        const y0 = (H - (hn + hp + 4)) / 2;
        pdf.text(lineas, W / 2, y0 + fn * 0.3528, { align: "center", lineHeightFactor: 1.15 });
        pdf.setFontSize(fp);
        pdf.text(plata(precio), W / 2, y0 + hn + 4 + hp, { align: "center" });
      }
    }
    pdf.save(`etiquetas-${new Date().toISOString().slice(0, 10)}.pdf`);
    setMsg(`PDF generado: ${sel.reduce((t, s) => t + Math.max(1, s.copias), 0)} etiquetas.`);
  }

  // Vista previa a escala: el ancho de la caja es fijo y el resto se proporciona.
  const prev = sel[0] ? { nombre: sel[0].nombre, precio: precioDe(porId.get(sel[0].id)) } : { nombre: "Ropita Talle 10", precio: 12500 };
  const esc = 260 / (cfg.ancho * 10); // px por mm
  const px = (pt: number) => pt * 0.3528 * esc;

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Etiquetas</h1>
      {msg && <p className="text-sm text-muted">{msg}</p>}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-4">
          <section className="space-y-2 rounded-lg border border-line p-3">
            <b className="text-sm">1. Buscar y agregar productos (incluye fracciones)</b>
            <input className={input} placeholder="Nombre o código…" value={q} onChange={(e) => setQ(e.target.value)} />
            <ul className="max-h-64 divide-y divide-line overflow-auto text-sm">
              {resultados.map((p) => (
                <li key={p.id_producto}>
                  <button className="flex min-h-11 w-full items-center justify-between gap-2 p-2 text-left hover:bg-hover" onClick={() => agregar(p)}>
                    <span>{etiquetaDe(p)}</span><span className="shrink-0">{plata(precioDe(p))} ＋</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
          {cambios.length > 0 && (
            <section className="space-y-2 rounded-lg border border-line p-3">
              <b className="text-sm">Últimas modificaciones de precio (para reimprimir)</b>
              <ul className="max-h-64 divide-y divide-line overflow-auto text-sm">
                {cambios.filter((c) => porId.has(c.id_producto)).map((c) => {
                  const p = porId.get(c.id_producto)!;
                  return (
                    <li key={c.id_producto}>
                      <button className="flex min-h-11 w-full items-center justify-between gap-2 p-2 text-left hover:bg-hover" onClick={() => agregar(p)}>
                        <span>{etiquetaDe(p)}<span className="block text-xs text-muted">{new Date(c.fecha_actualizacion).toLocaleString("es-AR", { dateStyle: "short", timeStyle: "short" })}</span></span>
                        <span className="shrink-0">{plata(precioDe(p))} ＋</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </div>
        <div className="space-y-4">
          <section className="space-y-3 rounded-lg border border-line p-3">
            <b className="text-sm">2. Medidas y letra</b>
            <div className="grid grid-cols-2 gap-3 text-sm">
              <label>Ancho (cm)<input type="number" step="0.1" className={input} value={cfg.ancho} onChange={num("ancho")} /></label>
              <label>Alto (cm)<input type="number" step="0.1" className={input} value={cfg.alto} onChange={num("alto")} /></label>
              <label>Letra del nombre (pt)<input type="number" className={input} value={cfg.letraNombre} onChange={num("letraNombre")} /></label>
              <label>Letra del precio (pt)<input type="number" className={input} value={cfg.letraPrecio} onChange={num("letraPrecio")} /></label>
              <label className="col-span-2">Precio a imprimir
                <select className={input} value={cfg.precio} onChange={(e) => setCfg((c) => ({ ...c, precio: e.target.value as Cfg["precio"] }))}>
                  <option value="publico">Precio público</option><option value="reventa">Precio de reventa</option>
                </select>
              </label>
            </div>
            <div className="flex justify-center rounded bg-hover p-3">
              <div className="flex flex-col items-center justify-center overflow-hidden border-2 border-dashed border-ink bg-white text-center text-black"
                style={{ width: cfg.ancho * 10 * esc, height: cfg.alto * 10 * esc, padding: 3 * esc }}>
                <div style={{ fontSize: px(cfg.letraNombre), lineHeight: 1.15, fontWeight: 700 }}>{prev.nombre}</div>
                <div style={{ fontSize: px(cfg.letraPrecio), fontWeight: 700, marginTop: 4 * esc }}>{plata(prev.precio)}</div>
              </div>
            </div>
            <p className="text-xs text-muted">Si el texto no entra, el PDF achica la letra solo para que quepa.</p>
          </section>
          <section className="space-y-2 rounded-lg border border-line p-3">
            <b className="text-sm">3. Etiquetas a imprimir ({sel.reduce((t, s) => t + Math.max(1, s.copias), 0)})</b>
            {sel.length === 0 && <p className="text-sm text-muted">Todavía no agregaste productos.</p>}
            {sel.map((s) => (
              <div key={s.id} className="flex flex-wrap items-center gap-2 text-sm">
                <input className={input + " flex-1 min-w-48"} value={s.nombre} onChange={(e) => cambiar(s.id, { nombre: e.target.value })} aria-label="Nombre en la etiqueta" />
                <input type="number" min={1} className={input + " w-20"} value={s.copias} onChange={(e) => cambiar(s.id, { copias: Math.max(1, Number(e.target.value)) })} aria-label="Copias" />
                <button className={btn} onClick={() => setSel((x) => x.filter((y) => y.id !== s.id))}>Quitar</button>
              </div>
            ))}
            <p className="text-xs text-muted">El nombre se edita solo para la etiqueta; no cambia el producto.</p>
            <button className={btn + " w-full bg-accent text-accent-fg"} onClick={generar}>Generar PDF</button>
          </section>
        </div>
      </div>
    </div>
  );
}
