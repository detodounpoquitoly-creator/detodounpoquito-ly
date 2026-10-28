"use client";
import { useEffect, useMemo, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { traerTodo } from "@/lib/supabase/todo";
import BuscadorProducto from "@/components/panel/BuscadorProducto";

const sb = supabaseBrowser();
type Prov = { id_proveedor: number; razon_social: string };
type Prod = { id_producto: number; nombre: string; codigo_interno: string; categoria: string | null; es_fraccion: boolean };
type Linea = { uid: number; id_producto: string; cantidad: string; costo: string; desc: string };
type Comp = { id_comprobante: number; tipo_comprobante: string; numero_comprobante: string; fecha_comprobante: string; total_comprobante: number; proveedores: { id_proveedor: number; razon_social: string } | null };
const input = "w-full rounded-md border border-line bg-panel px-3 py-2 text-sm outline-none focus:border-accent";
const btn = "rounded-md border border-line px-3 py-2 text-sm hover:bg-hover";
const money = (n: number) => n.toLocaleString("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 2 });
// uid: clave estable de cada fila, así el buscador de cada una no se mezcla al quitar filas o al vaciar el formulario.
let sigUid = 0;
const vacia = (): Linea => ({ uid: ++sigUid, id_producto: "", cantidad: "1", costo: "", desc: "0" });
const TIPOS = ["FACTURA_A", "FACTURA_B", "FACTURA_C", "REMITO", "OTRO"];

export default function ComprasPage() {
  const [provs, setProvs] = useState<Prov[]>([]);
  const [prods, setProds] = useState<Prod[]>([]);
  const [comps, setComps] = useState<Comp[]>([]);
  const [idProv, setIdProv] = useState("");
  const [tipo, setTipo] = useState("FACTURA_A");
  const [numero, setNumero] = useState("");
  const [fecha, setFecha] = useState(new Date().toISOString().slice(0, 10));
  const [iva, setIva] = useState("0");
  const [perc, setPerc] = useState("0");
  const [lineas, setLineas] = useState<Linea[]>(() => [vacia()]);
  const [nuevoProv, setNuevoProv] = useState<{ razon_social: string; cuit: string } | null>(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [filtProv, setFiltProv] = useState("");
  const [filtTipo, setFiltTipo] = useState("");
  const [filtDesde, setFiltDesde] = useState("");
  const [filtHasta, setFiltHasta] = useState("");

  async function cargar() {
    const [a, b, c] = await Promise.all([
      sb.from("proveedores").select("id_proveedor,razon_social").eq("estado", "ACTIVO").order("razon_social"),
      traerTodo((a, b) => sb.from("productos").select("id_producto,nombre,codigo_interno,categoria,es_fraccion").eq("estado", "ACTIVO").order("nombre").order("id_producto").range(a, b)),
      traerTodo((a, b) => sb.from("comprobantes_compra").select("id_comprobante,tipo_comprobante,numero_comprobante,fecha_comprobante,total_comprobante,proveedores(id_proveedor,razon_social)").order("id_comprobante", { ascending: false }).range(a, b)),
    ]);
    const err = a.error || b.error || c.error; if (err) return setMsg(err.message);
    setProvs((a.data ?? []) as Prov[]); setProds((b.data ?? []) as Prod[]); setComps((c.data ?? []) as unknown as Comp[]);
  }
  useEffect(() => { cargar(); }, []);

  const compsVisibles = useMemo(() => comps.filter((c) => {
    if (filtProv && String(c.proveedores?.id_proveedor) !== filtProv) return false;
    if (filtTipo && c.tipo_comprobante !== filtTipo) return false;
    if (filtDesde && c.fecha_comprobante < filtDesde) return false;
    if (filtHasta && c.fecha_comprobante > filtHasta) return false;
    return true;
  }), [comps, filtProv, filtTipo, filtDesde, filtHasta]);
  const totalFiltrado = useMemo(() => compsVisibles.reduce((s, c) => s + Number(c.total_comprobante), 0), [compsVisibles]);

  const subtotal = useMemo(() => lineas.reduce((s, l) => s + (Number(l.cantidad) || 0) * (Number(l.costo) || 0) * (1 - (Number(l.desc) || 0) / 100), 0), [lineas]);
  const total = subtotal + (Number(iva) || 0) + (Number(perc) || 0);
  const setL = (i: number, k: keyof Linea, v: string) => setLineas((ls) => ls.map((l, j) => (j === i ? { ...l, [k]: v } : l)));

  async function crearProv() {
    if (!nuevoProv) return;
    const cuit = nuevoProv.cuit.replace(/\D/g, "");
    if (nuevoProv.razon_social.trim().length < 2 || cuit.length !== 11) return setMsg("Razón social y CUIT de 11 dígitos.");
    const r = await sb.from("proveedores").insert({ razon_social: nuevoProv.razon_social.trim(), cuit, estado: "ACTIVO" }).select("id_proveedor").single();
    if (r.error) return setMsg(r.error.message);
    setNuevoProv(null); await cargar(); setIdProv(String(r.data.id_proveedor)); setMsg("Proveedor creado.");
  }

  async function guardar() {
    const items = lineas.filter((l) => l.id_producto);
    if (!idProv || !numero.trim() || !items.length) return setMsg("Elegí proveedor, número de comprobante y al menos un producto.");
    if (items.some((l) => !(Number(l.cantidad) > 0) || l.costo === "" || Number(l.costo) < 0)) return setMsg("Revisá cantidades y costos.");
    setBusy(true);
    const { error } = await sb.rpc("registrar_compra", {
      p_id_proveedor: Number(idProv), p_tipo: tipo, p_numero: numero.trim(), p_fecha: fecha,
      p_items: items.map((l) => ({ id_producto: Number(l.id_producto), cantidad: Number(l.cantidad), precio_unitario: Number(l.costo), descuento_pct: Number(l.desc) || 0 })),
      p_total_iva: Number(iva) || 0, p_percepciones: Number(perc) || 0,
    });
    setBusy(false);
    if (error) return setMsg(error.message);
    setNumero(""); setIva("0"); setPerc("0"); setLineas([vacia()]); setMsg("Compra registrada: stock, costos y precios actualizados."); cargar();
  }

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Compras</h1>
      <div className="space-y-3 rounded-md border border-line bg-panel p-3">
        <div className="grid gap-3 sm:grid-cols-4">
          <label className="text-sm sm:col-span-2">Proveedor
            <div className="flex gap-2">
              <select className={input} value={idProv} onChange={(e) => setIdProv(e.target.value)}>
                <option value="">Elegir…</option>
                {provs.map((p) => <option key={p.id_proveedor} value={p.id_proveedor}>{p.razon_social}</option>)}
              </select>
              <button type="button" className={btn} onClick={() => setNuevoProv({ razon_social: "", cuit: "" })}>+ Nuevo</button>
            </div></label>
          <label className="text-sm">Tipo
            <select className={input} value={tipo} onChange={(e) => setTipo(e.target.value)}>{TIPOS.map((t) => <option key={t}>{t}</option>)}</select></label>
          <label className="text-sm">N° comprobante<input className={input} value={numero} onChange={(e) => setNumero(e.target.value)} placeholder="0001-00001234" /></label>
          <label className="text-sm">Fecha<input type="date" className={input} value={fecha} onChange={(e) => setFecha(e.target.value)} /></label>
        </div>
        {nuevoProv && (
          <div className="grid gap-2 rounded-md border border-line p-2 sm:grid-cols-3">
            <input className={input} placeholder="Razón social" value={nuevoProv.razon_social} onChange={(e) => setNuevoProv({ ...nuevoProv, razon_social: e.target.value })} />
            <input className={input} placeholder="CUIT (11 dígitos)" value={nuevoProv.cuit} onChange={(e) => setNuevoProv({ ...nuevoProv, cuit: e.target.value })} />
            <div className="flex gap-2"><button className={btn} onClick={crearProv}>Guardar proveedor</button><button className={btn} onClick={() => setNuevoProv(null)}>Cancelar</button></div>
          </div>
        )}
        <div className="space-y-2">
          {lineas.map((l, i) => (
            <div key={l.uid} className="grid items-start gap-2 sm:grid-cols-12">
              <BuscadorProducto className="sm:col-span-5" productos={prods} onSelect={(p) => setL(i, "id_producto", p ? String(p.id_producto) : "")} />
              <input type="number" step="any" className={input + " sm:col-span-2"} placeholder="Cantidad" value={l.cantidad} onChange={(e) => setL(i, "cantidad", e.target.value)} />
              <input type="number" step="any" className={input + " sm:col-span-2"} placeholder="Costo unit." value={l.costo} onChange={(e) => setL(i, "costo", e.target.value)} />
              <input type="number" step="any" className={input + " sm:col-span-2"} placeholder="Desc. %" value={l.desc} onChange={(e) => setL(i, "desc", e.target.value)} />
              <button type="button" className={btn + " sm:col-span-1"} onClick={() => setLineas((ls) => (ls.length > 1 ? ls.filter((_, j) => j !== i) : ls))}>✕</button>
            </div>
          ))}
          <button type="button" className={btn} onClick={() => setLineas((ls) => [...ls, vacia()])}>+ Agregar producto</button>
        </div>
        <div className="grid gap-3 sm:grid-cols-4">
          <label className="text-sm">IVA ($)<input type="number" step="any" className={input} value={iva} onChange={(e) => setIva(e.target.value)} /></label>
          <label className="text-sm">Percepciones ($)<input type="number" step="any" className={input} value={perc} onChange={(e) => setPerc(e.target.value)} /></label>
          <div className="text-sm sm:col-span-2 sm:text-right">Subtotal {money(subtotal)} · <span className="text-lg font-bold">Total {money(total)}</span></div>
        </div>
        <div className="flex items-center gap-3">
          <button className={btn + " bg-accent text-accent-fg"} disabled={busy} onClick={guardar}>{busy ? "Guardando…" : "Registrar compra"}</button>
          {msg && <span className="text-sm text-muted">{msg}</span>}
        </div>
        <p className="text-xs text-muted">Al registrar: suma stock, actualiza el costo y recalcula el precio público (con su margen, redondeado a la centena) y suma el total a la deuda del proveedor.</p>
      </div>
      <div className="space-y-2">
        <div className="flex flex-wrap gap-2">
          <select className={btn} value={filtProv} onChange={(e) => setFiltProv(e.target.value)}>
            <option value="">Todos los proveedores</option>
            {provs.map((p) => <option key={p.id_proveedor} value={p.id_proveedor}>{p.razon_social}</option>)}
          </select>
          <select className={btn} value={filtTipo} onChange={(e) => setFiltTipo(e.target.value)}>
            <option value="">Todos los tipos</option>
            {TIPOS.map((t) => <option key={t}>{t}</option>)}
          </select>
          <input type="date" className={btn} value={filtDesde} onChange={(e) => setFiltDesde(e.target.value)} title="Desde" />
          <input type="date" className={btn} value={filtHasta} onChange={(e) => setFiltHasta(e.target.value)} title="Hasta" />
          {(filtProv || filtTipo || filtDesde || filtHasta) && (
            <button className={btn} onClick={() => { setFiltProv(""); setFiltTipo(""); setFiltDesde(""); setFiltHasta(""); }}>Limpiar filtros</button>
          )}
          <span className="ml-auto self-center text-sm text-muted">{compsVisibles.length} de {comps.length} · <span className="font-semibold">{money(totalFiltrado)}</span></span>
        </div>
        <div className="overflow-x-auto rounded-md border border-line bg-panel">
          <table className="w-full text-sm">
            <thead className="text-left text-muted"><tr><th className="p-2">Fecha</th><th className="p-2">Proveedor</th><th className="p-2">Comprobante</th><th className="p-2 text-right">Total</th></tr></thead>
            <tbody>
              {compsVisibles.map((c) => (
                <tr key={c.id_comprobante} className="border-t border-line">
                  <td className="p-2">{new Date(c.fecha_comprobante + "T12:00").toLocaleDateString("es-AR")}</td>
                  <td className="p-2">{c.proveedores?.razon_social ?? "—"}</td>
                  <td className="p-2">{c.tipo_comprobante} {c.numero_comprobante}</td>
                  <td className="p-2 text-right">{money(Number(c.total_comprobante))}</td>
                </tr>
              ))}
              {!compsVisibles.length && <tr><td className="p-3 text-muted" colSpan={4}>{comps.length ? "Sin resultados para este filtro." : "Todavía no hay compras."}</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
