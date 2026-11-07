"use client";
import { useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { traerTodo } from "@/lib/supabase/todo";
import { MAX_BANNERS, vigente } from "@/lib/ofertas";

const sb = supabaseBrowser();
type Prod = { id_producto: number; nombre: string; precio_publico: number | null };
type Of = { id_oferta: number; id_producto: number; precio_oferta: number; desde: string; hasta: string | null; activa: boolean; banner: boolean };
const input = "w-full rounded-md border border-line bg-panel px-3 py-2 text-sm outline-none focus:border-accent";
const btn = "rounded-md border border-line px-3 py-2 text-sm hover:bg-hover";
const money = (n: number) => n.toLocaleString("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 });

export default function OfertasPage() {
  const [prods, setProds] = useState<Prod[]>([]);
  const [ofs, setOfs] = useState<Of[]>([]);
  const [idp, setIdp] = useState("");
  const [precio, setPrecio] = useState("");
  const [hasta, setHasta] = useState("");
  const [msg, setMsg] = useState("");
  const [esBanner, setEsBanner] = useState(false);
  const [buscar, setBuscar] = useState("");

  // Consulta sin tocar estado; el resultado se aplica después (en el montaje, dentro de una promesa).
  function pedir() {
    return Promise.all([
      // Más de 1000 activos: traerTodo pide en tandas (una sola consulta corta en 1000).
      traerTodo<Prod>((a, b) => sb.from("panel_productos").select("id_producto,nombre,precio_publico").eq("estado", "ACTIVO").order("nombre").order("id_producto").range(a, b)),
      sb.from("ofertas").select("*").order("id_oferta", { ascending: false }),
    ]);
  }
  function aplicar([p, o]: Awaited<ReturnType<typeof pedir>>) {
    if (p.error || o.error) return setMsg((p.error || o.error)!.message);
    setProds((p.data ?? []) as Prod[]); setOfs((o.data ?? []) as Of[]);
    // /panel/ofertas?producto=ID (desde Productos → Costo bajó → Hacer oferta): deja el producto elegido.
    const id = new URLSearchParams(window.location.search).get("producto");
    if (id) setIdp((actual) => actual || id);
  }
  async function cargar() { aplicar(await pedir()); }
  useEffect(() => {
    let vigente = true;
    pedir().then((r) => { if (vigente) aplicar(r); });
    return () => { vigente = false; };
  }, []);

  const nombre = (id: number) => prods.find((p) => p.id_producto === id)?.nombre ?? `#${id}`;
  const normal = (id: number) => prods.find((p) => p.id_producto === id)?.precio_publico ?? null;
  // Búsqueda sin distinguir mayúsculas ni tildes; el producto ya elegido siempre queda en la lista.
  const sinTildes = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
  const termino = sinTildes(buscar.trim());
  const prodsFiltrados = prods.filter((p) => p.id_producto === Number(idp) || !termino || sinTildes(p.nombre).includes(termino));

  async function crear() {
    const pr = Number(precio), p = prods.find((x) => x.id_producto === Number(idp));
    if (!p || !(pr > 0)) return setMsg("Elegí producto y precio de oferta.");
    if (p.precio_publico != null && pr >= p.precio_publico) return setMsg("La oferta tiene que ser menor al precio público.");
    if (esBanner && bannersVigentes() >= MAX_BANNERS) return setMsg(`Ya hay ${MAX_BANNERS} ofertas en banner. Quitá una antes de sumar otra.`);
    const r = await sb.from("ofertas").insert({ id_producto: p.id_producto, precio_oferta: pr, banner: esBanner, hasta: hasta ? new Date(hasta + "T23:59:59").toISOString() : null }).select("id_oferta").single();
    if (r.error) return setMsg(r.error.message);
    const aviso = await fetch("/api/push/oferta", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id_oferta: r.data.id_oferta }) });
    const j = await aviso.json().catch(() => ({}));
    setIdp(""); setPrecio(""); setHasta(""); setEsBanner(false);
    setMsg(aviso.ok ? `Oferta creada y avisada a ${j.enviados ?? 0} de ${j.total ?? 0} clientes suscriptos.` : "Oferta creada, pero no se pudieron enviar los avisos.");
    cargar();
  }
  const bannersVigentes = () => ofs.filter((o) => o.banner && vigente(o)).length;
  async function alternarBanner(o: Of) {
    if (!o.banner && bannersVigentes() >= MAX_BANNERS) return setMsg(`Ya hay ${MAX_BANNERS} ofertas en banner. Quitá una antes de sumar otra.`);
    const r = await sb.from("ofertas").update({ banner: !o.banner }).eq("id_oferta", o.id_oferta);
    if (r.error) return setMsg(r.error.message); cargar();
  }
  async function alternar(o: Of) {
    const r = await sb.from("ofertas").update({ activa: !o.activa }).eq("id_oferta", o.id_oferta);
    if (r.error) return setMsg(r.error.message); cargar();
  }
  async function borrar(o: Of) {
    const r = await sb.from("ofertas").delete().eq("id_oferta", o.id_oferta);
    if (r.error) return setMsg(r.error.message); cargar();
  }

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Ofertas</h1>
      <div className="grid gap-3 rounded-md border border-line bg-panel p-3 sm:grid-cols-4">
        <div className="space-y-2 text-sm sm:col-span-2">
          <input type="search" className={input} placeholder="Buscar producto…" value={buscar} onChange={(e) => setBuscar(e.target.value)} aria-label="Buscar producto" />
          <label className="block">Producto
            <select className={`${input} mt-1`} value={idp} onChange={(e) => setIdp(e.target.value)}>
              <option value="">Elegir…</option>
              {prodsFiltrados.map((p) => <option key={p.id_producto} value={p.id_producto}>{p.nombre}{p.precio_publico != null ? ` — ${money(Number(p.precio_publico))}` : ""}</option>)}
            </select></label>
        </div>
        <label className="text-sm">Precio de oferta<input type="number" step="any" className={input} value={precio} onChange={(e) => setPrecio(e.target.value)} /></label>
        <label className="text-sm">Hasta (opcional)<input type="date" className={input} value={hasta} onChange={(e) => setHasta(e.target.value)} /></label>
        <div className="flex items-center gap-3 sm:col-span-4">
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={esBanner} onChange={(e) => setEsBanner(e.target.checked)} /> Mostrar como banner (máx. {MAX_BANNERS})</label>
          <button className={btn} onClick={crear}>Crear oferta</button>
          {msg && <span className="text-sm text-muted">{msg}</span>}
        </div>
      </div>
      <div className="overflow-x-auto rounded-md border border-line bg-panel">
        <table className="w-full text-sm">
          <thead className="text-left text-muted"><tr><th className="p-2">Producto</th><th className="p-2 text-right">Normal</th><th className="p-2 text-right">Oferta</th><th className="p-2">Hasta</th><th className="p-2">Estado</th><th className="p-2"></th></tr></thead>
          <tbody>
            {ofs.map((o) => (
              <tr key={o.id_oferta} className="border-t border-line">
                <td className="p-2">{nombre(o.id_producto)}</td>
                <td className="p-2 text-right">{normal(o.id_producto) != null ? money(Number(normal(o.id_producto))) : "—"}</td>
                <td className="p-2 text-right font-semibold text-accent">{money(Number(o.precio_oferta))}</td>
                <td className="p-2">{o.hasta ? new Date(o.hasta).toLocaleDateString("es-AR") : "Sin fecha"}</td>
                <td className="p-2">{vigente(o) ? "Vigente" : o.activa ? "Fuera de fecha" : "Pausada"}</td>
                <td className="flex gap-2 p-2">
                  <button className={btn} onClick={() => alternarBanner(o)}>{o.banner ? "Quitar banner" : "Poner en banner"}</button>
                  <button className={btn} onClick={() => alternar(o)}>{o.activa ? "Pausar" : "Activar"}</button>
                  <button className={btn} onClick={() => borrar(o)}>Borrar</button>
                </td>
              </tr>
            ))}
            {!ofs.length && <tr><td className="p-3 text-muted" colSpan={6}>Todavía no hay ofertas.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
