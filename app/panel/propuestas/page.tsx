"use client";
import { useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";

const sb = supabaseBrowser();
type Prod = { id_producto: number; nombre: string; codigo_interno: string; stock_actual: number; stock_minimo: number };
type Prop = { id_propuesta: number; id_producto: number | null; nombre_nuevo: string | null; categoria_nueva: string | null; proveedores_evaluar: string | null; costos_referencia: string | null; buscar_proveedor: boolean; cantidad_sugerida: number; motivo: string | null; estado: string; created_at: string };
const input = "w-full rounded-md border border-line bg-panel px-3 py-2 text-sm outline-none focus:border-accent";
const btn = "rounded-md border border-line px-3 py-2 text-sm hover:bg-hover";

export default function PropuestasPage() {
  const [prods, setProds] = useState<Prod[]>([]);
  const [props, setProps] = useState<Prop[]>([]);
  const [idp, setIdp] = useState("");
  const [cant, setCant] = useState("");
  const [motivo, setMotivo] = useState("");
  const [ver, setVer] = useState("PENDIENTE");
  const [msg, setMsg] = useState("");
  const [nuevo, setNuevo] = useState(false);
  const [nn, setNn] = useState({ nombre: "", categoria: "", proveedores: "", costos: "", buscar: false });

  // Consulta sin tocar estado; el resultado se aplica después (en el montaje, dentro de una promesa).
  function pedir() {
    return Promise.all([
      sb.from("panel_productos").select("id_producto,nombre,codigo_interno,stock_actual,stock_minimo").eq("estado", "ACTIVO").order("nombre"),
      sb.from("propuestas_compra").select("*").order("id_propuesta", { ascending: false }).limit(200),
    ]);
  }
  function aplicar([a, b]: Awaited<ReturnType<typeof pedir>>) {
    const err = a.error || b.error; if (err) return setMsg(err.message);
    setProds(((a.data ?? []) as (Omit<Prod, "stock_actual" | "stock_minimo"> & { stock_actual: number | string; stock_minimo: number | string })[]).map((p) => ({ ...p, stock_actual: Number(p.stock_actual), stock_minimo: Number(p.stock_minimo) })));
    setProps(((b.data ?? []) as (Omit<Prop, "cantidad_sugerida"> & { cantidad_sugerida: number | string })[]).map((p) => ({ ...p, cantidad_sugerida: Number(p.cantidad_sugerida) })));
  }
  async function cargar() { aplicar(await pedir()); }
  useEffect(() => {
    let vigente = true;
    pedir().then((r) => { if (vigente) aplicar(r); });
    return () => { vigente = false; };
  }, []);

  const prod = (id: number) => prods.find((p) => p.id_producto === id);
  const pendientes = new Set(props.filter((p) => p.estado === "PENDIENTE" && p.id_producto).map((p) => p.id_producto as number));

  async function agregarNuevo() {
    if (!nn.nombre.trim() || !(Number(cant) > 0)) return setMsg("Poné nombre y cantidad.");
    const r = await sb.from("propuestas_compra").insert({
      nombre_nuevo: nn.nombre.trim(), categoria_nueva: nn.categoria.trim() || null, cantidad_sugerida: Number(cant),
      motivo: motivo || null, proveedores_evaluar: nn.proveedores.trim() || null, costos_referencia: nn.costos.trim() || null, buscar_proveedor: nn.buscar,
    });
    if (r.error) return setMsg(r.error.message);
    setNn({ nombre: "", categoria: "", proveedores: "", costos: "", buscar: false }); setCant(""); setMotivo(""); setMsg("Propuesta de producto nuevo creada."); cargar();
  }

  async function agregar() {
    if (!idp || !(Number(cant) > 0)) return setMsg("Elegí producto y cantidad.");
    if (pendientes.has(Number(idp))) return setMsg("Ese producto ya tiene una propuesta pendiente.");
    const r = await sb.from("propuestas_compra").insert({ id_producto: Number(idp), cantidad_sugerida: Number(cant), motivo: motivo || null });
    if (r.error) return setMsg(r.error.message);
    setIdp(""); setCant(""); setMotivo(""); setMsg("Propuesta creada."); cargar();
  }

  // Productos en o bajo el stock mínimo que todavía no tienen propuesta pendiente: sugiere reponer hasta el doble del mínimo.
  async function cargarBajoStock() {
    const filas = prods
      .filter((p) => p.stock_minimo > 0 && p.stock_actual <= p.stock_minimo && !pendientes.has(p.id_producto))
      .map((p) => ({ id_producto: p.id_producto, cantidad_sugerida: Math.max(p.stock_minimo * 2 - p.stock_actual, 1), motivo: "Stock bajo el mínimo" }));
    if (!filas.length) return setMsg("No hay productos bajo el mínimo sin propuesta.");
    const r = await sb.from("propuestas_compra").insert(filas);
    if (r.error) return setMsg(r.error.message);
    setMsg(`${filas.length} propuestas creadas desde stock bajo.`); cargar();
  }

  async function estado(p: Prop, e: string) {
    const r = await sb.from("propuestas_compra").update({ estado: e }).eq("id_propuesta", p.id_propuesta);
    if (r.error) return setMsg(r.error.message); cargar();
  }
  async function cambiarCant(p: Prop, v: string) {
    if (!(Number(v) > 0)) return;
    const r = await sb.from("propuestas_compra").update({ cantidad_sugerida: Number(v) }).eq("id_propuesta", p.id_propuesta);
    if (r.error) return setMsg(r.error.message); cargar();
  }

  const lista = props.filter((p) => p.estado === ver);

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Propuestas de compra</h1>
      <div className="grid gap-3 rounded-md border border-line bg-panel p-3 sm:grid-cols-6">
        <div className="flex gap-2 sm:col-span-6">
          <button className={btn + (!nuevo ? " border-accent" : "")} onClick={() => setNuevo(false)}>Producto existente</button>
          <button className={btn + (nuevo ? " border-accent" : "")} onClick={() => setNuevo(true)}>Producto nuevo</button>
        </div>
        {!nuevo ? (<>
          <select className={input + " sm:col-span-2"} value={idp} onChange={(e) => setIdp(e.target.value)}>
            <option value="">Producto…</option>
            {prods.map((p) => <option key={p.id_producto} value={p.id_producto}>{p.codigo_interno} · {p.nombre} (stock {p.stock_actual})</option>)}
          </select>
          <input type="number" step="any" className={input} placeholder="Cantidad" value={cant} onChange={(e) => setCant(e.target.value)} />
          <input className={input + " sm:col-span-2"} placeholder="Motivo (opcional)" value={motivo} onChange={(e) => setMotivo(e.target.value)} />
          <button className={btn + " bg-accent text-accent-fg"} onClick={agregar}>Agregar</button>
        </>) : (<>
          <input className={input + " sm:col-span-3"} placeholder="Producto nuevo (ej: Ambiental interior en aerosol)" value={nn.nombre} onChange={(e) => setNn({ ...nn, nombre: e.target.value })} />
          <input className={input + " sm:col-span-2"} placeholder="Categoría (ej: Antiparasitarios)" value={nn.categoria} onChange={(e) => setNn({ ...nn, categoria: e.target.value })} />
          <input type="number" step="any" className={input} placeholder="Cantidad mín." value={cant} onChange={(e) => setCant(e.target.value)} />
          <input className={input + " sm:col-span-3"} placeholder="Proveedores a evaluar (ej: Imida + 1 o 2 a buscar)" value={nn.proveedores} onChange={(e) => setNn({ ...nn, proveedores: e.target.value })} />
          <input className={input + " sm:col-span-3"} placeholder="Costos de referencia (ej: 17.000 / 15.000)" value={nn.costos} onChange={(e) => setNn({ ...nn, costos: e.target.value })} />
          <input className={input + " sm:col-span-4"} placeholder="Notas (ej: pedir descuento por volumen)" value={motivo} onChange={(e) => setMotivo(e.target.value)} />
          <label className="flex items-center gap-2 text-sm sm:col-span-1"><input type="checkbox" checked={nn.buscar} onChange={(e) => setNn({ ...nn, buscar: e.target.checked })} />Buscar proveedor</label>
          <button className={btn + " bg-accent text-accent-fg"} onClick={agregarNuevo}>Agregar</button>
        </>)}
        <div className="flex flex-wrap items-center gap-3 sm:col-span-6">
          <button className={btn} onClick={cargarBajoStock}>Cargar productos con stock bajo</button>
          {msg && <span className="text-sm text-muted">{msg}</span>}
        </div>
      </div>

      <div className="flex gap-2">
        {["PENDIENTE", "APROBADA", "DESCARTADA"].map((e) => (
          <button key={e} className={btn + (ver === e ? " border-accent" : "")} onClick={() => setVer(e)}>{e[0] + e.slice(1).toLowerCase()} ({props.filter((p) => p.estado === e).length})</button>
        ))}
      </div>

      <div className="overflow-x-auto rounded-md border border-line bg-panel">
        <table className="w-full text-sm">
          <thead className="text-left text-muted"><tr><th className="p-2">Producto</th><th className="p-2 text-right">Stock</th><th className="p-2 text-right">Cantidad</th><th className="p-2">Motivo</th><th className="p-2"></th></tr></thead>
          <tbody>
            {lista.map((p) => (
              <tr key={p.id_propuesta} className="border-t border-line">
                <td className="p-2">
                  {p.id_producto ? (prod(p.id_producto)?.nombre ?? `#${p.id_producto}`) : (
                    <div>
                      <span className="mr-2 rounded bg-accent px-1.5 py-0.5 text-[10px] font-bold text-accent-fg">NUEVO</span>{p.nombre_nuevo}
                      {p.categoria_nueva && <span className="ml-2 text-xs text-muted">{p.categoria_nueva}</span>}
                      <div className="text-xs text-muted">
                        {p.proveedores_evaluar && <>Proveedores: {p.proveedores_evaluar}. </>}
                        {p.costos_referencia && <>Costos ref.: {p.costos_referencia}. </>}
                        {p.buscar_proveedor && <b>Buscar proveedor.</b>}
                      </div>
                    </div>
                  )}
                </td>
                <td className="p-2 text-right">{p.id_producto ? prod(p.id_producto)?.stock_actual ?? "—" : "—"}</td>
                <td className="p-2 text-right">
                  {p.estado === "PENDIENTE"
                    ? <input type="number" step="any" defaultValue={p.cantidad_sugerida} className={input + " !w-24 text-right"} onBlur={(e) => e.target.value !== String(p.cantidad_sugerida) && cambiarCant(p, e.target.value)} />
                    : p.cantidad_sugerida}
                </td>
                <td className="p-2">{p.motivo ?? ""}</td>
                <td className="flex gap-2 p-2">
                  {p.estado === "PENDIENTE"
                    ? <><button className={btn} onClick={() => estado(p, "APROBADA")}>Aprobar</button><button className={btn} onClick={() => estado(p, "DESCARTADA")}>Descartar</button></>
                    : <button className={btn} onClick={() => estado(p, "PENDIENTE")}>Volver a pendiente</button>}
                </td>
              </tr>
            ))}
            {!lista.length && <tr><td className="p-3 text-muted" colSpan={5}>Sin propuestas en este estado.</td></tr>}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted">Las aprobadas son tu lista de qué comprar. La compra en sí se registra en Compras cuando llega la factura.</p>
    </div>
  );
}
