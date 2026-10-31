"use client";
import { useEffect, useState } from "react";
import { htmlCatalogo } from "@/lib/catalogo-html";

type Cat = { id: string; lista: string; etiqueta: string | null; creado_por: string | null; creado_en: string; vence_en: string; abierto_en: string | null; pedidos: number };
const input = "w-full rounded-md border border-line bg-panel px-3 py-2 text-sm outline-none focus:border-accent";
const btn = "min-h-11 rounded-md border border-line px-4 py-2 text-sm hover:bg-hover";
const fh = (d: string) => new Date(d).toLocaleString("es-AR", { dateStyle: "short", timeStyle: "short" });

export default function CatalogoPage() {
  const [lista, setLista] = useState<"publico" | "reventa">("publico");
  const [etiqueta, setEtiqueta] = useState("");
  const [titulo, setTitulo] = useState("Todo para tu mascota, hasta la puerta de casa");
  const [texto, setTexto] = useState("Alimento, juguetes, higiene y accesorios. Armá tu pedido y mandanoslo.");
  const [cats, setCats] = useState<Cat[]>([]);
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
    const html = htmlCatalogo({ token: j.id, api: location.origin, logo: location.origin + "/logo.png" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([html], { type: "text/html" }));
    a.download = `catalogo-${lista}${etiqueta ? "-" + etiqueta.replace(/[^\w-]+/g, "_") : ""}.html`;
    a.click();
    setMsg(`Catálogo ${lista} creado. Vence el ${fh(j.vence_en)}.`);
    cargar();
  }

  return (
    <div className="max-w-2xl space-y-4">
      <h1 className="text-xl font-semibold">Catálogo para enviar</h1>
      {msg && <p className="rounded-md border border-line p-3 text-sm">{msg}</p>}
      <section className="space-y-3 rounded-lg border border-line p-4 text-sm">
        <div className="flex gap-2">
          {(["publico", "reventa"] as const).map((l) => (
            <button key={l} onClick={() => setLista(l)} className={`min-h-11 flex-1 rounded-md border px-4 py-2 font-medium ${lista === l ? "border-accent bg-accent text-accent-fg" : "border-line hover:bg-hover"}`}>
              {l === "publico" ? "Catálogo público" : "Catálogo reventa"}
            </button>
          ))}
        </div>
        <label className="block">Para quién es (solo para vos, ayuda a reconocerlo)<input className={input} value={etiqueta} onChange={(e) => setEtiqueta(e.target.value)} placeholder="Ej.: Lucía – veterinaria" /></label>
        <label className="block">Título de la portada<input className={input} value={titulo} onChange={(e) => setTitulo(e.target.value)} /></label>
        <label className="block">Texto de la portada<textarea className={input} rows={2} value={texto} onChange={(e) => setTexto(e.target.value)} /></label>
        <button className={btn + " w-full bg-accent text-accent-fg"} disabled={ocupado} onClick={crear}>{ocupado ? "Creando…" : "Crear y descargar catalogo.html"}</button>
        <p className="text-xs text-muted">Dura 24 horas y queda atado al primer dispositivo que lo abre. Los precios y productos se cargan en vivo al abrirlo. Cada pedido entra como pedido web pendiente.</p>
      </section>
      <section className="space-y-2">
        <b className="text-sm">Últimos catálogos</b>
        <ul className="divide-y divide-line rounded-lg border border-line text-sm">
          {cats.length === 0 && <li className="p-3 text-muted">Todavía no creaste ninguno.</li>}
          {cats.map((c) => {
            const vencido = new Date(c.vence_en) < new Date();
            return (
              <li key={c.id} className="p-3">
                <b>{c.lista === "publico" ? "Público" : "Reventa"}</b>{c.etiqueta ? ` · ${c.etiqueta}` : ""}
                <span className="block text-xs text-muted">
                  {fh(c.creado_en)} · {vencido ? "vencido" : `vence ${fh(c.vence_en)}`} · {c.abierto_en ? "abierto" : "sin abrir"} · {c.pedidos} pedido{c.pedidos === 1 ? "" : "s"} · {c.creado_por}
                </span>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
