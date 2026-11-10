"use client";
import { useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";

const sb = supabaseBrowser();
type Candidata = { id: number; id_producto: number; url: string; fuente: string | null; productos: { nombre: string; imagen_url: string | null } | null };
type Grupo = { id_producto: number; nombre: string; actual: string | null; candidatas: Candidata[] };
const btn = "rounded-md border border-line px-3 py-1 text-sm hover:bg-hover";

export default function ImagenesPage() {
  const [grupos, setGrupos] = useState<Grupo[]>([]);
  const [msg, setMsg] = useState("");
  const [cargando, setCargando] = useState(true);

  async function cargar() {
    setCargando(true);
    const r = await sb
      .from("imagen_candidatas")
      .select("id,id_producto,url,fuente,productos(nombre,imagen_url)")
      .order("id_producto")
      .limit(2000);
    setCargando(false);
    if (r.error) return setMsg(r.error.message);
    const mapa = new Map<number, Grupo>();
    for (const c of (r.data ?? []) as unknown as Candidata[]) {
      let g = mapa.get(c.id_producto);
      if (!g) {
        g = { id_producto: c.id_producto, nombre: c.productos?.nombre ?? `#${c.id_producto}`, actual: c.productos?.imagen_url ?? null, candidatas: [] };
        mapa.set(c.id_producto, g);
      }
      g.candidatas.push(c);
    }
    setGrupos([...mapa.values()]);
  }
  useEffect(() => { cargar(); }, []);

  // Confirmar: esa URL pasa a imagen_url y se borran las demás candidatas del producto.
  async function confirmar(g: Grupo, c: Candidata) {
    const up = await sb.from("productos").update({ imagen_url: c.url }).eq("id_producto", g.id_producto);
    if (up.error) return setMsg(up.error.message);
    const del = await sb.from("imagen_candidatas").delete().eq("id_producto", g.id_producto);
    if (del.error) return setMsg(del.error.message);
    setMsg(`Confirmada imagen de ${g.nombre}.`);
    cargar();
  }

  // Descartar: quita solo esa candidata. Si no quedan, el producto vuelve al proceso de búsqueda.
  async function descartar(g: Grupo, c: Candidata) {
    const del = await sb.from("imagen_candidatas").delete().eq("id", c.id);
    if (del.error) return setMsg(del.error.message);
    if (g.candidatas.length === 1) {
      const up = await sb.from("productos").update({ imagen_intentada_at: null }).eq("id_producto", g.id_producto);
      if (up.error) return setMsg(up.error.message);
      setMsg(`Descartada última candidata de ${g.nombre}: vuelve al proceso.`);
    } else {
      setMsg(`Descartada candidata de ${g.nombre}.`);
    }
    cargar();
  }

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Confirmar imágenes</h1>
      <p className="text-sm opacity-70">Cada producto puede tener varias candidatas. Confirmar copia esa imagen al producto y quita las demás; descartar quita solo esa candidata.</p>
      {msg && <p className="text-sm">{msg}</p>}
      {cargando ? (
        <p className="text-sm opacity-70">Cargando…</p>
      ) : grupos.length === 0 ? (
        <p className="text-sm opacity-70">No hay candidatas pendientes.</p>
      ) : (
        <div className="space-y-3">
          {grupos.map((g) => (
            <div key={g.id_producto} className="rounded-md border border-line bg-panel p-3">
              <p className="mb-2 font-semibold">{g.nombre} <span className="text-xs opacity-60">#{g.id_producto}</span></p>
              <div className="flex flex-wrap gap-3">
                <div className="text-center text-xs">
                  <p className="mb-1 opacity-70">Actual</p>
                  {g.actual ? <img src={g.actual} alt="" className="h-20 w-20 object-contain" /> : <div className="grid h-20 w-20 place-items-center">—</div>}
                </div>
                {g.candidatas.map((c) => (
                  <div key={c.id} className="text-center text-xs">
                    <p className="mb-1 opacity-70">{c.fuente ?? "candidata"}</p>
                    <img src={c.url} alt="" className="h-20 w-20 object-contain" />
                    <div className="mt-1 flex gap-1">
                      <button className={btn} onClick={() => confirmar(g, c)}>Confirmar</button>
                      <button className={btn} onClick={() => descartar(g, c)}>Descartar</button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
