"use client";
import { useEffect, useMemo, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";

const sb = supabaseBrowser();
type Candidata = { id: number; id_producto: number; url: string; fuente: string | null; productos: { nombre: string; imagen_url: string | null } | null };
type Grupo = { id_producto: number; nombre: string; actual: string | null; candidatas: Candidata[] };
type SinImagen = { id_producto: number; nombre: string; categoria: string | null };
const btn = "rounded-md border border-line px-3 py-1 text-sm hover:bg-hover";
const POR_VEZ = 50;
const MAX_BYTES = 500 * 1024;
const TIPOS = ["image/jpeg", "image/png", "image/webp"];
const sinTildes = (t: string) => (t ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export default function ImagenesPage() {
  const [vista, setVista] = useState<"candidatas" | "sin">("candidatas");
  const [grupos, setGrupos] = useState<Grupo[]>([]);
  const [sin, setSin] = useState<SinImagen[]>([]);
  const [msg, setMsg] = useState("");
  const [cargando, setCargando] = useState(true);
  const [q, setQ] = useState("");
  const [hasta, setHasta] = useState(POR_VEZ);
  const [urls, setUrls] = useState<Record<number, string>>({});
  const [ocupado, setOcupado] = useState<number | null>(null);

  async function cargarCandidatas() {
    const r = await sb
      .from("imagen_candidatas")
      .select("id,id_producto,url,fuente,productos(nombre,imagen_url)")
      .order("id_producto")
      .limit(2000);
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

  // Productos con imagen_url vacío (null o ""), de a 1000 para no cortar en el límite de la API.
  async function cargarSinImagen() {
    const todos: SinImagen[] = [];
    for (let a = 0; ; a += 1000) {
      const r = await sb
        .from("productos")
        .select("id_producto,nombre,categoria")
        .or("imagen_url.is.null,imagen_url.eq.")
        .is("id_producto_padre", null) // los hijos (fraccionados) heredan la imagen del padre: no se listan
        .order("nombre")
        .order("id_producto")
        .range(a, a + 999);
      if (r.error) return setMsg(r.error.message);
      todos.push(...((r.data ?? []) as SinImagen[]));
      if ((r.data ?? []).length < 1000) break;
    }
    setSin(todos);
  }

  async function cargar() {
    await Promise.all([cargarCandidatas(), cargarSinImagen()]);
    setCargando(false);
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

  // Guarda la URL en el producto y lo saca de la lista "Sin imagen" al instante.
  async function guardarUrl(p: SinImagen, url: string) {
    if (!/^https?:\/\//i.test(url)) return setMsg(`${p.nombre}: la imagen tiene que ser una URL http(s).`);
    setOcupado(p.id_producto);
    const up = await sb.from("productos").update({ imagen_url: url }).eq("id_producto", p.id_producto);
    setOcupado(null);
    if (up.error) return setMsg(`Error con la imagen de ${p.nombre}: ${up.error.message}`);
    setSin((xs) => xs.filter((x) => x.id_producto !== p.id_producto));
    setUrls((u) => { const n = { ...u }; delete n[p.id_producto]; return n; });
    // Igual que Confirmar: con la imagen ya cargada, se quitan las candidatas pendientes de ese producto.
    const del = await sb.from("imagen_candidatas").delete().eq("id_producto", p.id_producto);
    setMsg(del.error ? `Imagen guardada en ${p.nombre}, pero no se pudieron quitar sus candidatas: ${del.error.message}` : `Imagen guardada en ${p.nombre}.`);
    cargarCandidatas();
  }

  // Subir archivo: bucket público "portada" (solo administradores pueden subir, lo dice la política del bucket).
  async function subirArchivo(p: SinImagen, f: File | undefined) {
    if (!f) return;
    if (!TIPOS.includes(f.type)) return setMsg(`${p.nombre}: la imagen tiene que ser JPG, PNG o WebP.`);
    if (f.size > MAX_BYTES) return setMsg(`${p.nombre}: la imagen pesa más de 500 KB.`);
    setOcupado(p.id_producto);
    const ruta = `productos/${p.id_producto}-${Date.now()}.${f.type.split("/")[1]}`;
    const sub = await sb.storage.from("portada").upload(ruta, f, { contentType: f.type, cacheControl: "3600" });
    if (sub.error) { setOcupado(null); return setMsg(`No se pudo subir la imagen de ${p.nombre}: ${sub.error.message}`); }
    const { data } = sb.storage.from("portada").getPublicUrl(ruta);
    setOcupado(null);
    await guardarUrl(p, data.publicUrl);
  }

  const candidatasPorProducto = useMemo(() => new Map(grupos.map((g) => [g.id_producto, g.candidatas.length])), [grupos]);
  const termino = sinTildes(q.trim());
  const filtrados = useMemo(
    () => (termino === "" ? sin : sin.filter((p) => sinTildes(p.nombre).includes(termino) || sinTildes(p.categoria ?? "").includes(termino))),
    [sin, termino],
  );
  const tab = (activo: boolean) =>
    `rounded-md px-3 py-1.5 text-sm font-semibold ${activo ? "bg-accent text-accent-fg" : "border border-line hover:bg-hover"}`;

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Confirmar imágenes</h1>
      <div className="flex flex-wrap gap-2">
        <button className={tab(vista === "candidatas")} onClick={() => setVista("candidatas")}>Candidatas ({grupos.length})</button>
        <button className={tab(vista === "sin")} onClick={() => setVista("sin")}>Sin imagen ({sin.length})</button>
      </div>
      {msg && <p className="text-sm">{msg}</p>}
      {cargando ? (
        <p className="text-sm opacity-70">Cargando…</p>
      ) : vista === "candidatas" ? (
        <>
          <p className="text-sm opacity-70">Cada producto puede tener varias candidatas. Confirmar copia esa imagen al producto y quita las demás; descartar quita solo esa candidata.</p>
          {grupos.length === 0 ? (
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
        </>
      ) : (
        <>
          <p className="text-sm opacity-70">Productos con la imagen vacía. Pegá una URL o subí un archivo (JPG, PNG o WebP, hasta 500 KB): al guardar, el producto sale de esta lista. Las presentaciones fraccionadas heredan la imagen del producto padre, por eso no aparecen acá.</p>
          <input value={q} onChange={(e) => { setQ(e.target.value); setHasta(POR_VEZ); }} placeholder="Buscar por nombre o categoría…"
            className="w-full max-w-md rounded-md border border-line bg-panel px-3 py-2 text-sm" />
          {filtrados.length === 0 ? (
            <p className="text-sm opacity-70">{sin.length === 0 ? "No quedan productos sin imagen." : "Ningún producto coincide con la búsqueda."}</p>
          ) : (
            <div className="space-y-2">
              {filtrados.slice(0, hasta).map((p) => {
                const nc = candidatasPorProducto.get(p.id_producto) ?? 0;
                const url = urls[p.id_producto] ?? "";
                return (
                  <div key={p.id_producto} className="flex flex-wrap items-center gap-2 rounded-md border border-line bg-panel p-3">
                    <div className="min-w-48 flex-1">
                      <p className="font-semibold">{p.nombre} <span className="text-xs opacity-60">#{p.id_producto}</span></p>
                      <p className="text-xs opacity-70">
                        {p.categoria ?? "Sin categoría"}
                        {nc > 0 && <> · <button className="underline" onClick={() => setVista("candidatas")}>{nc} candidata{nc > 1 ? "s" : ""}</button></>}
                      </p>
                    </div>
                    <input value={url} onChange={(e) => setUrls((u) => ({ ...u, [p.id_producto]: e.target.value }))}
                      onKeyDown={(e) => { if (e.key === "Enter" && url.trim()) guardarUrl(p, url.trim()); }}
                      placeholder="Pegar URL de la imagen" disabled={ocupado === p.id_producto}
                      className="w-64 max-w-full rounded-md border border-line bg-panel px-2 py-1 text-sm" />
                    <button className={btn} disabled={ocupado === p.id_producto || !url.trim()} onClick={() => guardarUrl(p, url.trim())}>Guardar</button>
                    <label className={`${btn} cursor-pointer`}>
                      Subir archivo
                      <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" disabled={ocupado === p.id_producto}
                        onChange={(e) => { subirArchivo(p, e.target.files?.[0]); e.target.value = ""; }} />
                    </label>
                  </div>
                );
              })}
              {filtrados.length > hasta && (
                <div className="flex justify-center pt-2">
                  <button className={btn} onClick={() => setHasta((n) => n + POR_VEZ)}>Ver más ({filtrados.length - hasta} restantes)</button>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
