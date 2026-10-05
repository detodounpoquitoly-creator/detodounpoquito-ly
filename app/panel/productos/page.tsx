"use client";
import { useEffect, useMemo, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";

const sb = supabaseBrowser();

type Form = {
  id_producto?: number;
  codigo_interno: string;
  nombre: string;
  categoria: string;
  marca: string;
  descripcion: string;
  imagen_url: string;
  tiene_iva: boolean;
  es_fraccion: boolean;
  tipo_fraccion: string;
  stock_actual: number;
  stock_minimo: number;
  estado: string;
  visible_web: boolean;
  costo_unitario: number;
  precio_publico: number;
  precio_reventa: number;
  margen_publico: number;
};

const vacio: Form = {
  codigo_interno: "", nombre: "", categoria: "", marca: "", descripcion: "",
  imagen_url: "", tiene_iva: true, es_fraccion: false, tipo_fraccion: "",
  stock_actual: 0, stock_minimo: 0, estado: "ACTIVO", visible_web: false,
  costo_unitario: 0, precio_publico: 0, precio_reventa: 0, margen_publico: 0,
};

const input = "w-full rounded-md border border-line bg-panel px-3 py-2 text-sm outline-none focus:border-accent";
const btn = "rounded-md border border-line px-3 py-2 text-sm hover:bg-hover";

export default function ProductosPage() {
  const [items, setItems] = useState<Form[]>([]);
  const [q, setQ] = useState("");
  const [form, setForm] = useState<Form | null>(null);
  const [msg, setMsg] = useState("");
  const [margenes, setMargenes] = useState<{ categoria: string; presentacion: string; margen: number }[]>([]);

  async function cargar() {
    const [p, pr] = await Promise.all([
      sb.from("productos").select("*").order("nombre"),
      sb.from("precios").select("*"),
    ]);
    if (p.error) return setMsg(p.error.message);
    const precios = new Map((pr.data ?? []).map((x: any) => [x.id_producto, x]));
    setItems(
      (p.data ?? []).map((x: any) => ({
        ...vacio,
        ...x,
        marca: x.marca ?? "", descripcion: x.descripcion ?? "",
        imagen_url: x.imagen_url ?? "", tipo_fraccion: x.tipo_fraccion ?? "",
        costo_unitario: Number(precios.get(x.id_producto)?.costo_unitario ?? 0),
        precio_publico: Number(precios.get(x.id_producto)?.precio_publico ?? 0),
        precio_reventa: Number(precios.get(x.id_producto)?.precio_reventa ?? 0),
        margen_publico: Number(precios.get(x.id_producto)?.margen_publico ?? 0),
        stock_actual: Number(x.stock_actual), stock_minimo: Number(x.stock_minimo),
      }))
    );
  }
  useEffect(() => {
    cargar();
    sb.from("margenes_categoria").select("categoria,presentacion,margen").then((r) => setMargenes((r.data ?? []).map((m: any) => ({ ...m, margen: Number(m.margen) }))));
  }, []);

  const filtrados = useMemo(() => {
    const t = q.trim().toLowerCase();
    return t
      ? items.filter((i) =>
          [i.nombre, i.codigo_interno, i.categoria, i.marca].join(" ").toLowerCase().includes(t))
      : items;
  }, [items, q]);

  async function guardar() {
    if (!form) return;
    if (!form.nombre || !form.codigo_interno || !form.categoria)
      return setMsg("Faltan código, nombre o categoría.");
    const f = form;
    const prod: any = {
      codigo_interno: f.codigo_interno, nombre: f.nombre, categoria: f.categoria,
      marca: f.marca || null, descripcion: f.descripcion || null,
      imagen_url: f.imagen_url || null, tiene_iva: f.tiene_iva,
      es_fraccion: f.es_fraccion, tipo_fraccion: f.es_fraccion ? f.tipo_fraccion || null : null,
      stock_minimo: f.stock_minimo, estado: f.estado, visible_web: f.visible_web,
      fecha_actualizacion: new Date().toISOString(),
    };
    let id = f.id_producto;
    if (id) {
      const r = await sb.from("productos").update(prod).eq("id_producto", id);
      if (r.error) return setMsg(r.error.message);
    } else {
      const r = await sb.from("productos")
        .insert({ ...prod, stock_actual: f.stock_actual })
        .select("id_producto").single();
      if (r.error) return setMsg(r.error.message);
      id = r.data.id_producto;
      if (f.stock_actual > 0) {
        const { data: { user } } = await sb.auth.getUser();
        await sb.from("movimientos_stock").insert({
          id_producto: id, tipo_movimiento: "ENTRADA", cantidad: f.stock_actual,
          stock_resultante: f.stock_actual, origen: "ALTA_PRODUCTO", usuario_responsable: user?.email ?? "admin",
        });
      }
    }
    const margen = (v: number) => (f.costo_unitario > 0 ? ((v - f.costo_unitario) / f.costo_unitario) * 100 : 0);
    const precio = {
      id_producto: id, costo_unitario: f.costo_unitario,
      precio_publico: f.precio_publico, margen_publico: margen(f.precio_publico),
      precio_reventa: f.precio_reventa, margen_reventa: margen(f.precio_reventa),
      fecha_actualizacion: new Date().toISOString(),
    };
    const ex = await sb.from("precios").select("id_precio").eq("id_producto", id).limit(1);
    const r2 = ex.data?.length
      ? await sb.from("precios").update(precio).eq("id_producto", id)
      : await sb.from("precios").insert(precio);
    if (r2.error) return setMsg(r2.error.message);
    setForm(null); setMsg("Guardado."); cargar();
  }

  async function alternarEstado(p: Form) {
    // No se borra: el producto puede tener ventas/compras asociadas. Se desactiva.
    const estado = p.estado === "ACTIVO" ? "INACTIVO" : "ACTIVO";
    const r = await sb.from("productos").update({ estado, visible_web: estado === "ACTIVO" ? p.visible_web : false })
      .eq("id_producto", p.id_producto!);
    if (r.error) return setMsg(r.error.message);
    cargar();
  }

  // Margen sugerido según categoría (y presentación si es fraccionado). Ignora tildes y mayúsculas.
  const norm = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
  const sugerido = (f: Form) => {
    const cat = norm(f.categoria).replace(/s$/, "");
    const rows = margenes.filter((m) => norm(m.categoria).replace(/s$/, "") === cat);
    const pres = f.es_fraccion ? rows.find((m) => norm(m.presentacion) === norm(f.tipo_fraccion)) : rows.find((m) => m.presentacion === "No");
    return pres ? pres.margen : null;
  };
  const set = (k: keyof Form, v: any) => setForm((f) => {
    if (!f) return f;
    const n = { ...f, [k]: v };
    if (!f.id_producto && (k === "categoria" || k === "es_fraccion" || k === "tipo_fraccion")) {
      const m = sugerido(n);
      if (m != null) { n.margen_publico = m; if (n.costo_unitario > 0) n.precio_publico = calc(n.costo_unitario, m); }
    }
    return n;
  });
  // Regla: precio público = costo × (1 + margen/100), redondeado hacia arriba a la centena.
  const calc = (costo: number, m: number) => Math.ceil((costo * (1 + m / 100)) / 100) * 100;
  const numCalc = (k: "costo_unitario" | "margen_publico") => (e: any) => {
    const v = Number(e.target.value);
    setForm((f) => {
      if (!f) return f;
      const n = { ...f, [k]: v };
      if (n.costo_unitario > 0 && n.margen_publico > 0) n.precio_publico = calc(n.costo_unitario, n.margen_publico);
      return n;
    });
  };
  const num = (k: keyof Form) => (e: any) => set(k, Number(e.target.value));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold">Productos</h1>
        <input className={input + " max-w-xs"} placeholder="Buscar nombre, código, marca…"
          value={q} onChange={(e) => setQ(e.target.value)} />
        <button className={btn} onClick={() => setForm({ ...vacio })}>+ Nuevo producto</button>
        {msg && <span className="text-sm text-muted">{msg}</span>}
      </div>

      <div className="overflow-x-auto rounded-md border border-line bg-panel">
        <table className="w-full text-sm">
          <thead className="text-left text-muted">
            <tr>
              <th className="p-2">Código</th><th className="p-2">Nombre</th>
              <th className="p-2">Categoría</th><th className="p-2 text-right">Stock</th>
              <th className="p-2 text-right">P. público</th><th className="p-2">Web</th>
              <th className="p-2">Estado</th><th className="p-2"></th>
            </tr>
          </thead>
          <tbody>
            {filtrados.map((p) => (
              <tr key={p.id_producto} className="border-t border-line">
                <td className="p-2">{p.codigo_interno}</td>
                <td className="p-2">{p.nombre}{p.es_fraccion ? ` (${p.tipo_fraccion || "fracción"})` : ""}</td>
                <td className="p-2">{p.categoria}</td>
                <td className={"p-2 text-right " + (p.stock_actual <= p.stock_minimo ? "text-accent" : "")}>{p.stock_actual}</td>
                <td className="p-2 text-right">${p.precio_publico.toLocaleString("es-AR")}</td>
                <td className="p-2">{p.visible_web ? "Sí" : "No"}</td>
                <td className="p-2">{p.estado}</td>
                <td className="flex gap-2 p-2">
                  <button className={btn} onClick={() => setForm(p)}>Editar</button>
                  <button className={btn} onClick={() => alternarEstado(p)}>
                    {p.estado === "ACTIVO" ? "Desactivar" : "Activar"}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {form && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="max-h-[90vh] w-full max-w-2xl space-y-3 overflow-y-auto rounded-lg border border-line bg-panel p-4">
            <h2 className="text-lg font-semibold">{form.id_producto ? "Editar" : "Nuevo"} producto</h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="text-sm">Código interno*<input className={input} value={form.codigo_interno} onChange={(e) => set("codigo_interno", e.target.value)} /></label>
              <label className="text-sm">Nombre*<input className={input} value={form.nombre} onChange={(e) => set("nombre", e.target.value)} /></label>
              <label className="text-sm">Categoría*<input list="cats" className={input} value={form.categoria} onChange={(e) => set("categoria", e.target.value)} /></label>
              <datalist id="cats"><option value="ALIMENTOS" /><option value="ARTÍCULOS" /><option value="QUÍMICOS" /></datalist>
              <label className="text-sm">Marca<input className={input} value={form.marca} onChange={(e) => set("marca", e.target.value)} /></label>
              <label className="text-sm">Costo<input type="number" step="any" className={input} value={form.costo_unitario} onChange={numCalc("costo_unitario")} /></label>
              <label className="text-sm">Margen público %<input type="number" step="any" className={input} value={form.margen_publico} onChange={numCalc("margen_publico")} /></label>
              <label className="text-sm">Precio público<input type="number" step="any" className={input} value={form.precio_publico} onChange={num("precio_publico")} /></label>
              <label className="text-sm">Precio reventa<input type="number" step="any" className={input} value={form.precio_reventa} onChange={num("precio_reventa")} /></label>
              <label className="text-sm">Stock mínimo<input type="number" step="any" className={input} value={form.stock_minimo} onChange={num("stock_minimo")} /></label>
              {!form.id_producto && (
                <label className="text-sm">Stock inicial<input type="number" step="any" className={input} value={form.stock_actual} onChange={num("stock_actual")} /></label>
              )}
              <label className="text-sm">URL de imagen<input className={input} value={form.imagen_url} onChange={(e) => set("imagen_url", e.target.value)} /></label>
            </div>
            <label className="block text-sm">Descripción<textarea className={input} rows={2} value={form.descripcion} onChange={(e) => set("descripcion", e.target.value)} /></label>
            <div className="flex flex-wrap items-center gap-4 text-sm">
              <label><input type="checkbox" checked={form.tiene_iva} onChange={(e) => set("tiene_iva", e.target.checked)} /> Tiene IVA</label>
              <label><input type="checkbox" checked={form.visible_web} onChange={(e) => set("visible_web", e.target.checked)} /> Visible en la web</label>
              <label><input type="checkbox" checked={form.es_fraccion} onChange={(e) => set("es_fraccion", e.target.checked)} /> Se vende fraccionado</label>
              {form.es_fraccion && (
                <input className={input + " max-w-[10rem]"} placeholder="kg, litro…" value={form.tipo_fraccion} onChange={(e) => set("tipo_fraccion", e.target.value)} />
              )}
            </div>
            <div className="flex justify-end gap-2">
              <button className={btn} onClick={() => setForm(null)}>Cancelar</button>
              <button className={btn + " !border-accent !bg-accent !text-accent-fg hover:!bg-accent"} onClick={guardar}>Guardar</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
