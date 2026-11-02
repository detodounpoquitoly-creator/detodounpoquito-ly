"use client";
import { useEffect, useMemo, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { traerTodo } from "@/lib/supabase/todo";

const sb = supabaseBrowser();
type Prod = { id_producto: number; codigo_interno: string; nombre: string; es_fraccion: boolean; tipo_fraccion: string | null; precio_publico: number | null; precio_reventa: number | null };
// Una etiqueta = un ticket. Si el producto tiene presentaciones (x1/x3/x5), el ticket lleva todas en un mismo bloque.
type Sel = { id: number; nombre: string; copias: number; hijos: number[] };
type Cfg = { ancho: number; alto: number; letraNombre: number; letraPrecio: number; precio: "publico" | "reventa" };
type Cambio = { id_producto: number; fecha_actualizacion: string };
type Tipo = "todos" | "fraccion" | "unidad";

const CFG0: Cfg = { ancho: 8, alto: 8, letraNombre: 28, letraPrecio: 48, precio: "publico" };
const input = "w-full rounded-md border border-line bg-panel px-3 py-2 text-sm outline-none focus:border-accent";
const selectCls = "rounded border border-line bg-panel px-2 py-1 text-sm";
const btn = "min-h-11 rounded-md border border-line px-4 py-2 text-sm hover:bg-hover";
const btnFila = "min-h-11 rounded-md border border-line px-3 py-1 text-sm hover:bg-hover";
const card = "space-y-3 rounded-lg border border-line bg-panel p-4";
const titulo = "text-sm font-semibold text-muted";
const th = "p-2 text-left text-xs font-semibold text-muted";
const td = "p-2 text-sm";
const zebra = (idx: number) => (idx % 2 === 1 ? "bg-hover/40" : "");
const plata = (n: number) => "$" + Math.round(n).toLocaleString("es-AR");

export default function EtiquetasPage() {
  const [prods, setProds] = useState<Prod[]>([]);
  const [q, setQ] = useState("");
  const [tipo, setTipo] = useState<Tipo>("todos");
  const [sel, setSel] = useState<Sel[]>([]);
  const [cfg, setCfg] = useState<Cfg>(CFG0);
  const [cambios, setCambios] = useState<Cambio[]>([]);
  const [padres, setPadres] = useState<{ id: number; padre: number | null; cantidad: number | null }[]>([]);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    try { const g = localStorage.getItem("etiquetas_cfg"); if (g) setCfg({ ...CFG0, ...JSON.parse(g) }); } catch {}
    traerTodo<Prod>((a, b) => sb.from("panel_productos").select("id_producto,codigo_interno,nombre,es_fraccion,tipo_fraccion,precio_publico,precio_reventa").order("nombre").order("id_producto").range(a, b))
      .then((r) => { if (r.error) setMsg(r.error.message); setProds((r.data ?? []) as Prod[]); });
    // Vínculo padre → presentaciones hijas (x1/x3/x5). panel_productos no lo expone, así que se lee de productos.
    traerTodo<{ id_producto: number; id_producto_padre: number | null; cantidad_fraccion: number | null }>((a, b) => sb.from("productos").select("id_producto,id_producto_padre,cantidad_fraccion").order("id_producto").range(a, b))
      .then((r) => { if (!r.error) setPadres((r.data ?? []).map((x) => ({ id: x.id_producto, padre: x.id_producto_padre, cantidad: x.cantidad_fraccion }))); });
    // Últimos precios modificados (si el usuario no puede leer precios, la lista queda vacía).
    sb.from("precios").select("id_producto,fecha_actualizacion").not("fecha_actualizacion", "is", null).order("fecha_actualizacion", { ascending: false }).limit(30)
      .then((r) => setCambios((r.data ?? []) as Cambio[]));
  }, []);
  useEffect(() => { try { localStorage.setItem("etiquetas_cfg", JSON.stringify(cfg)); } catch {} }, [cfg]);

  const porId = useMemo(() => new Map(prods.map((p) => [p.id_producto, p])), [prods]);
  const precioDe = (p?: Prod) => Number((cfg.precio === "reventa" ? p?.precio_reventa : p?.precio_publico) ?? 0);
  const etiquetaDe = (p: Prod) => p.nombre + (p.es_fraccion && p.tipo_fraccion && !p.nombre.toLowerCase().includes(p.tipo_fraccion.toLowerCase()) ? ` x ${p.tipo_fraccion}` : "");
  // Presentaciones hijas: no aparecen como filas sueltas; se agregan dentro del ticket de su padre.
  const cantidadDe = useMemo(() => new Map(padres.map((x) => [x.id, x.cantidad ?? 0])), [padres]);
  const esHijo = useMemo(() => new Set(padres.filter((x) => x.padre != null).map((x) => x.id)), [padres]);
  const hijosDe = useMemo(() => {
    const m = new Map<number, Prod[]>();
    for (const x of padres) {
      if (x.padre == null) continue;
      const h = porId.get(x.id); if (!h) continue;
      m.set(x.padre, [...(m.get(x.padre) ?? []), h]);
    }
    for (const arr of m.values()) arr.sort((a, b) => (cantidadDe.get(a.id_producto) ?? 0) - (cantidadDe.get(b.id_producto) ?? 0));
    return m;
  }, [padres, porId, cantidadDe]);
  const resultados = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return [];
    return prods.filter((p) => !esHijo.has(p.id_producto) && (tipo === "todos" || (tipo === "fraccion") === p.es_fraccion) && [p.nombre, p.codigo_interno].join(" ").toLowerCase().includes(t)).slice(0, 40);
  }, [prods, q, tipo, esHijo]);

  // Un solo ticket por producto: si tiene presentaciones con precio, van todas en el mismo bloque.
  const agregar = (p: Prod) => setSel((s) => (s.some((x) => x.id === p.id_producto) ? s : [...s, {
    id: p.id_producto,
    nombre: etiquetaDe(p),
    copias: 1,
    hijos: (hijosDe.get(p.id_producto) ?? []).filter((h) => precioDe(h) > 0).map((h) => h.id_producto),
  }]));
  const cambiar = (id: number, c: Partial<Sel>) => setSel((s) => s.map((x) => (x.id === id ? { ...x, ...c } : x)));
  const num = (k: keyof Cfg) => (e: React.ChangeEvent<HTMLInputElement>) => setCfg((c) => ({ ...c, [k]: Math.max(0, Number(e.target.value)) }));

  // Renglones de un ticket: nombre, precio del bulto y las presentaciones (x1, x3, x5) debajo.
  const renglonesDe = (s: Sel) => ({
    nombre: s.nombre,
    precio: precioDe(porId.get(s.id)),
    lineas: s.hijos
      .map((id) => porId.get(id))
      .filter((h): h is Prod => !!h)
      .map((h) => ({ cantidad: cantidadDe.get(h.id_producto) ?? 0, precio: precioDe(h) }))
      .sort((a, b) => a.cantidad - b.cantidad)
      .map((l) => `x${l.cantidad} ${plata(l.precio)}`),
  });

  async function generar() {
    if (!sel.length) return setMsg("Elegí al menos un producto.");
    const { jsPDF } = await import("jspdf");
    const W = cfg.ancho * 10, H = cfg.alto * 10; // mm
    const orient = W > H ? "landscape" : "portrait";
    const pdf = new jsPDF({ unit: "mm", format: [W, H], orientation: orient });
    const lh = (pt: number) => pt * 0.3528 * 1.15; // alto de línea en mm
    let primera = true;
    for (const s of sel) {
      const r = renglonesDe(s);
      for (let c = 0; c < Math.max(1, s.copias); c++) {
        if (!primera) pdf.addPage([W, H], orient);
        primera = false;
        const margen = 3, util = W - margen * 2;
        // Achica todo el ticket hasta que quepa en alto y ancho.
        let k = 1, lineasNombre: string[] = [], fn = 0, fp = 0, fl = 0, alto = 0;
        for (let i = 0; i < 40; i++) {
          fn = cfg.letraNombre * k; fp = cfg.letraPrecio * k; fl = fp * 0.6;
          pdf.setFont("helvetica", "bold"); pdf.setFontSize(fn);
          lineasNombre = pdf.splitTextToSize(r.nombre, util) as string[];
          alto = lineasNombre.length * lh(fn) + lh(fp) + r.lineas.length * lh(fl) + 2;
          pdf.setFontSize(fp);
          const anchoOk = pdf.getTextWidth(plata(r.precio)) <= util && r.lineas.every((t) => { pdf.setFontSize(fl); return pdf.getTextWidth(t) <= util; });
          if (alto <= H - margen * 2 && anchoOk) break;
          k *= 0.95;
        }
        let y = (H - alto) / 2;
        const linea = (texto: string, size: number, bold: boolean) => {
          pdf.setFont("helvetica", bold ? "bold" : "normal"); pdf.setFontSize(size);
          y += lh(size);
          pdf.text(texto, W / 2, y - size * 0.3528 * 0.25, { align: "center" });
        };
        for (const l of lineasNombre) linea(l, fn, true);
        linea(plata(r.precio), fp, true);
        y += 2;
        for (const t of r.lineas) linea(t, fl, false);
      }
    }
    pdf.save(`etiquetas-${new Date().toISOString().slice(0, 10)}.pdf`);
    setMsg(`PDF generado: ${sel.reduce((t, s) => t + Math.max(1, s.copias), 0)} etiquetas.`);
  }

  // Vista previa a escala: el ancho de la caja es fijo y el resto se proporciona.
  const prevSel = sel[0] ? renglonesDe(sel[0]) : { nombre: "Ropita Talle 10", precio: 12500, lineas: [] as string[] };
  const esc = 260 / (cfg.ancho * 10); // px por mm
  const px = (pt: number) => pt * 0.3528 * esc;

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Etiquetas</h1>
      {msg && <p className="text-sm text-muted">{msg}</p>}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-4">
          <section className={card}>
            <p className={titulo}>1. Buscar y agregar productos (incluye fracciones)</p>
            <div className="flex flex-wrap items-end gap-2">
              <input className={input + " max-w-xs"} placeholder="Nombre o código…" value={q} onChange={(e) => setQ(e.target.value)} />
              <label className="text-xs text-muted">Tipo
                <select className={selectCls + " ml-1"} value={tipo} onChange={(e) => setTipo(e.target.value as Tipo)}>
                  <option value="todos">Todos</option>
                  <option value="fraccion">Fraccionados</option>
                  <option value="unidad">Sin fraccionar</option>
                </select>
              </label>
            </div>
            {resultados.length > 0 && (
              <div className="max-h-64 overflow-auto">
                <table className="w-full">
                  <thead>
                    <tr><th className={th}>Producto</th><th className={`${th} text-right`}>Precio</th><th className={th}><span className="sr-only">Acción</span></th></tr>
                  </thead>
                  <tbody>
                    {resultados.map((p, idx) => {
                      const hijos = hijosDe.get(p.id_producto) ?? [];
                      return (
                        <tr key={p.id_producto} className={`border-t border-line ${zebra(idx)}`}>
                          <td className={td}>
                            {etiquetaDe(p)}
                            {hijos.length > 0 && (
                              <div className="text-xs text-muted">{hijos.map((h) => `x${cantidadDe.get(h.id_producto)} ${precioDe(h) > 0 ? plata(precioDe(h)) : "sin precio"}`).join(" · ")}</div>
                            )}
                          </td>
                          <td className={`${td} text-right font-mono`}>{plata(precioDe(p))}</td>
                          <td className={`${td} text-right`}>
                            <button className={btnFila} onClick={() => agregar(p)} title="Agrega un ticket con el producto y todas sus presentaciones">Agregar</button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            {!!q.trim() && resultados.length === 0 && <p className="text-sm text-muted">Ningún producto coincide con la búsqueda.</p>}
          </section>
          {cambios.length > 0 && (
            <section className={card}>
              <p className={titulo}>Últimas modificaciones de precio (para reimprimir)</p>
              <div className="max-h-64 overflow-auto">
                <table className="w-full">
                  <thead>
                    <tr><th className={th}>Producto</th><th className={th}>Modificado</th><th className={`${th} text-right`}>Precio</th><th className={th}><span className="sr-only">Acción</span></th></tr>
                  </thead>
                  <tbody>
                    {cambios.filter((c) => porId.has(c.id_producto) && !esHijo.has(c.id_producto)).map((c, idx) => {
                      const p = porId.get(c.id_producto)!;
                      return (
                        <tr key={`${c.id_producto}-${c.fecha_actualizacion}`} className={`border-t border-line ${zebra(idx)}`}>
                          <td className={td}>{etiquetaDe(p)}</td>
                          <td className={td}>{new Date(c.fecha_actualizacion).toLocaleString("es-AR", { dateStyle: "short", timeStyle: "short" })}</td>
                          <td className={`${td} text-right font-mono`}>{plata(precioDe(p))}</td>
                          <td className={`${td} text-right`}><button className={btnFila} onClick={() => agregar(p)}>Agregar</button></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>
        <div className="space-y-4">
          <section className={card}>
            <p className={titulo}>2. Medidas y letra</p>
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
                <div style={{ fontSize: px(cfg.letraNombre), lineHeight: 1.15, fontWeight: 700 }}>{prevSel.nombre}</div>
                <div style={{ fontSize: px(cfg.letraPrecio), fontWeight: 700, marginTop: 4 * esc }}>{plata(prevSel.precio)}</div>
                {prevSel.lineas.map((t, i) => (
                  <div key={i} style={{ fontSize: px(cfg.letraPrecio * 0.6), lineHeight: 1.15, fontWeight: 400 }}>{t}</div>
                ))}
              </div>
            </div>
            <p className="text-xs text-muted">Si el texto no entra, el PDF achica todo el ticket para que quepa.</p>
          </section>
          <section className={card}>
            <p className={titulo}>3. Etiquetas a imprimir ({sel.reduce((t, s) => t + Math.max(1, s.copias), 0)})</p>
            {sel.length === 0 && <p className="text-sm text-muted">Todavía no agregaste productos.</p>}
            {sel.map((s) => (
              <div key={s.id} className="flex flex-wrap items-center gap-2 text-sm">
                <input className={input + " flex-1 min-w-48"} value={s.nombre} onChange={(e) => cambiar(s.id, { nombre: e.target.value })} aria-label="Nombre en la etiqueta" />
                <input type="number" min={1} className={input + " w-20"} value={s.copias} onChange={(e) => cambiar(s.id, { copias: Math.max(1, Number(e.target.value)) })} aria-label="Copias" />
                <button className={btn} onClick={() => setSel((x) => x.filter((y) => y.id !== s.id))}>Quitar</button>
                {s.hijos.length > 0 && <p className="w-full text-xs text-muted">Ticket con {s.hijos.length} presentaciones: {renglonesDe(s).lineas.join(" · ")}</p>}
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
