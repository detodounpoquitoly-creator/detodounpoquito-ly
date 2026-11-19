"use client";
import { useEffect, useState } from "react";
import { htmlCatalogo } from "@/lib/catalogo-html";

type Cat = { id: string; lista: string; etiqueta: string | null; creado_por: string | null; creado_en: string; vence_en: string; abierto_en: string | null; pedidos: number };
type Estado = "todos" | "vigentes" | "vencidos" | "abiertos" | "sin_abrir";
const ESTADOS: { k: Estado; t: string }[] = [
  { k: "todos", t: "Todos" },
  { k: "vigentes", t: "Vigentes" },
  { k: "vencidos", t: "Vencidos" },
  { k: "abiertos", t: "Abiertos" },
  { k: "sin_abrir", t: "Sin abrir" },
];
const input = "w-full rounded-md border border-line bg-panel px-3 py-2 text-sm outline-none focus:border-accent";
const selectCls = "rounded border border-line bg-panel px-2 py-1 text-sm";
const btn = "min-h-11 rounded-md border border-line px-4 py-2 text-sm hover:bg-hover";
const card = "space-y-3 rounded-lg border border-line bg-panel p-4";
const tituloSec = "text-sm font-semibold text-muted";
const th = "p-2 text-left text-xs font-semibold text-muted";
const td = "p-2 text-sm";
const zebra = (idx: number) => (idx % 2 === 1 ? "bg-hover/40" : "");
const fh = (d: string) => new Date(d).toLocaleString("es-AR", { dateStyle: "short", timeStyle: "short" });

export default function CatalogoPage() {
  const [lista, setLista] = useState<"publico" | "reventa">("publico");
  const [etiqueta, setEtiqueta] = useState("");
  const [titulo, setTitulo] = useState("Todo para tu mascota, hasta la puerta de casa");
  const [texto, setTexto] = useState("Alimento, juguetes, higiene y accesorios. Armá tu pedido y mandanoslo.");
  const [cats, setCats] = useState<Cat[]>([]);
  const [filtroLista, setFiltroLista] = useState<"" | "publico" | "reventa">("");
  const [filtroEstado, setFiltroEstado] = useState<Estado>("todos");
  const [msg, setMsg] = useState("");
  const [ocupado, setOcupado] = useState(false);

  const cargar = () => fetch("/api/admin/catalogo").then((r) => r.json()).then((j) => setCats(j.catalogos ?? []));
  useEffect(() => { cargar(); }, []);

  async function crear() {
    setOcupado(true); setMsg("");
    const r = await fetch("/api/admin/catalogo", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lista, etiqueta, titulo, texto }) });
    const j = await r.json().catch(() => ({}));
    setOcupado(false);
    if (!r.ok) return setMsg(j.error ?? "No se pudo crear");
    // Ly: además del HTML descargable, queda el link para compartir al cliente
    // (abre la pagina /catalogo/[token] con los precios de su lista y hace el pedido).
    const url = `${location.origin}/catalogo/${j.id}`;
    try { await navigator.clipboard.writeText(url); setMsg(`Catálogo ${lista} creado. Link copiado: ${url} · Vence el ${fh(j.vence_en)}.`); }
    catch { setMsg(`Catálogo ${lista} creado. Link: ${url} · Vence el ${fh(j.vence_en)}.`); }
    const html = htmlCatalogo({ token: j.id, api: location.origin, logo: location.origin + "/logo.png" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([html], { type: "text/html" }));
    a.download = `catalogo-${lista}${etiqueta ? "-" + etiqueta.replace(/[^\w-]+/g, "_") : ""}.html`;
    a.click();
    cargar();
  }

  async function copiar(c: Cat) {
    const url = `${location.origin}/catalogo/${c.id}`;
    try { await navigator.clipboard.writeText(url); setMsg(`Link copiado: ${url}`); }
    catch { setMsg(`Link: ${url}`); }
  }

  const ahora = new Date();
  const catsFiltrados = cats.filter((c) => {
    const vencido = new Date(c.vence_en) < ahora;
    return (!filtroLista || c.lista === filtroLista) && (
      filtroEstado === "todos" ||
      (filtroEstado === "vigentes" && !vencido) ||
      (filtroEstado === "vencidos" && vencido) ||
      (filtroEstado === "abiertos" && !!c.abierto_en) ||
      (filtroEstado === "sin_abrir" && !c.abierto_en)
    );
  });

  return (
    <div className="max-w-4xl space-y-4">
      <h1 className="text-2xl font-semibold">Catálogo para enviar</h1>
      {msg && <p className="rounded-md border border-line bg-panel p-3 text-sm">{msg}</p>}
      <section className={card + " text-sm"}>
        <label className="block">Lista
          <select className={input} value={lista} onChange={(e) => setLista(e.target.value as "publico" | "reventa")}>
            <option value="publico">Catálogo público</option>
            <option value="reventa">Catálogo reventa</option>
          </select>
        </label>
        <label className="block">Para quién es (solo para vos, ayuda a reconocerlo)<input className={input} value={etiqueta} onChange={(e) => setEtiqueta(e.target.value)} placeholder="Ej.: Lucía – veterinaria" /></label>
        <label className="block">Título de la portada<input className={input} value={titulo} onChange={(e) => setTitulo(e.target.value)} /></label>
        <label className="block">Texto de la portada<textarea className={input} rows={2} value={texto} onChange={(e) => setTexto(e.target.value)} /></label>
        <button className={btn + " w-full bg-accent text-accent-fg"} disabled={ocupado} onClick={crear}>{ocupado ? "Creando…" : "Crear y descargar catalogo.html"}</button>
        <p className="text-xs text-muted">Dura 24 horas y queda atado al primer dispositivo que lo abre. Los precios y productos se cargan en vivo al abrirlo. Cada pedido entra como pedido web pendiente.</p>
      </section>
      <section className={card}>
        <p className={tituloSec}>Últimos catálogos ({catsFiltrados.length}{catsFiltrados.length !== cats.length ? ` de ${cats.length}` : ""})</p>
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-xs text-muted">Lista
            <select className={selectCls + " ml-1"} value={filtroLista} onChange={(e) => setFiltroLista(e.target.value as "" | "publico" | "reventa")}>
              <option value="">Todas</option>
              <option value="publico">Público</option>
              <option value="reventa">Reventa</option>
            </select>
          </label>
          <label className="text-xs text-muted">Estado
            <select className={selectCls + " ml-1"} value={filtroEstado} onChange={(e) => setFiltroEstado(e.target.value as Estado)}>
              {ESTADOS.map((e) => <option key={e.k} value={e.k}>{e.t}</option>)}
            </select>
          </label>
        </div>
        {cats.length === 0 && <p className="text-sm text-muted">Todavía no creaste ninguno.</p>}
        {cats.length > 0 && catsFiltrados.length === 0 && <p className="text-sm text-muted">Ningún catálogo cumple el filtro.</p>}
        {catsFiltrados.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr>
                  <th className={th}>Lista</th><th className={th}>Para quién</th><th className={th}>Creado</th>
                  <th className={th}>Vence</th><th className={th}>Apertura</th><th className={`${th} text-right`}>Pedidos</th><th className={th}>Creado por</th>
                </tr>
              </thead>
              <tbody>
                {catsFiltrados.map((c, idx) => {
                  const vencido = new Date(c.vence_en) < ahora;
                  return (
                    <tr key={c.id} className={`border-t border-line ${zebra(idx)}`}>
                      <td className={td}>{c.lista === "publico" ? "Público" : "Reventa"}</td>
                      <td className={td}>{c.etiqueta || "—"}</td>
                      <td className={td}>{fh(c.creado_en)}</td>
                      <td className={td}>{vencido ? <span className="text-muted">Vencido</span> : fh(c.vence_en)}</td>
                      <td className={td}>{c.abierto_en ? "Abierto" : "Sin abrir"}</td>
                      <td className={`${td} text-right font-mono`}>{c.pedidos}</td>
                      <td className={td}>{c.creado_por ?? "—"}</td>
                      <td className={`${td} whitespace-nowrap`}>
                        <button type="button" onClick={() => copiar(c)} className={btn + " mr-1"}>Copiar link</button>
                        <a href={`/catalogo/${c.id}`} target="_blank" rel="noopener noreferrer" className="text-sm underline">Abrir</a>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
