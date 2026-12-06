"use client";
// Alta de productos única del panel: la usan la página de alta (/panel/productos/nuevo, también desde el mapeo de
// comprobantes) y la vista de productos y stock (/panel/productos, en un modal).
// Progressive disclosure según la vista:
// - "stock": lo esencial a la vista (nombre, categoría, stock inicial, costos y precios); publicación, stock mínimo
//   y descripción quedan plegados en "Más opciones".
// - "gestion": todo desplegado y código editable; cada bloque respeta los permisos del usuario.
// Costos y precios: se completa el costo neto (sin IVA) o el costo con impuestos y el otro se calcula solo; IVA,
// percepción, retención y descuento recalculan el costo con impuestos, y cada cambio recalcula precio público y
// reventa con el margen de la categoría (lib/reglas-precios.ts, fórmula de la planilla Prod). Guarda por /api/stock/nuevo.
import { useEffect, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/client";
import { totalYAlta } from "@/lib/calculos-costos";
import {
  costoConDescuento, costoConImpuestos, costoSinImpuestos, ALICUOTAS_IVA, margenDe, margenSugerido, pctReventa,
  precioPublico as calcPublico, precioReventa as calcReventa, presentacionFraccion, opcionesPresentacion, esQuimico, nombreHijo, IDS_ENVASES, type MargenCategoria,
} from "@/lib/reglas-precios";

export type VistaProducto = "stock" | "gestion";

const CATEGORIAS = ["ARTÍCULOS", "ALIMENTOS", "QUÍMICOS"] as const;
const TIPO_FRACCION = ["unidad", "kg", "litro"] as const;

type Props = {
  vista?: VistaProducto;
  idItem?: number;
  nombreInicial?: string;
  marcaInicial?: string;
  costoInicial?: number;
  // Permisos del usuario (gestión). Sin la prop: administrador, puede todo.
  puede?: (permiso: string) => boolean;
  // Con callbacks (modal) no navega: avisa al terminar o cancelar.
  onListo?: (idProducto: number) => void;
  onCancelar?: () => void;
  // Porcentajes de margen: solo administrador. Sin la prop, no se muestran (privacidad comercial).
  verMargenes?: boolean;
};

type ProductoCreado = { id_producto: number; nombre: string; costo_unitario: number; cantidad_fraccion: number; tipo_fraccion: string };
type Fraccion = { id: string; nombre: string; cantidad: string; costo: string; precioPublico: string; precioReventa: string; guardada: boolean; id_producto?: number };
type Base = { tiene_iva: boolean; iva_pct: number; percepcion_pct: number; retencion_pct: number };
type Sugerencia = Base & { envases: Record<number, number>; costoBolsa: number; contenidoBolsa: number; categoria: string; tipoFraccion: string; margenes: MargenCategoria[] };

const label = "block text-xs font-medium text-muted mb-1";
const inputCls = "w-full rounded-md border border-line bg-panel px-3 py-2 text-sm outline-none focus:border-accent";
const tarjeta = "rounded-xl border border-line bg-panel p-5 space-y-4";
const btnPrimario = "rounded-md bg-accent px-5 py-2 text-sm font-semibold text-accent-fg hover:bg-accent/90 disabled:opacity-40";
const btnSecundario = "rounded-md border border-line px-5 py-2 text-sm font-semibold hover:bg-hover disabled:opacity-40";

const generarCodigo = () => Array.from(crypto.getRandomValues(new Uint8Array(4))).map((b) => b.toString(16).padStart(2, "0").toUpperCase()).join("");
const margenTexto = (precio: number, costo: number, b: Base) => (costo > 0 && precio > 0 ? margenDe(precio, costoConImpuestos(costo, b)).toFixed(1) + "%" : "—");

// Campos de costos y precios del formulario (texto, como los inputs).
type Costos = {
  categoria: string; costoNeto: string; costoImp: string; descuento: string;
  tieneIva: boolean; ivaPct: string; percepcion: string; retencion: string; precioPublico: string; precioReventa: string;
};
const impuestosDe = (x: Costos): Base => ({ tiene_iva: x.tieneIva, iva_pct: x.tieneIva ? Number(x.ivaPct) || 0 : 0, percepcion_pct: Number(x.percepcion) || 0, retencion_pct: Number(x.retencion) || 0 });
// Costo que se guarda: el neto con el descuento del proveedor aplicado.
const costoEfectivo = (x: Costos) => costoConDescuento(Number(x.costoNeto) || 0, Number(x.descuento) || 0);
// Precio público y reventa con el margen de la categoría sobre el costo con impuestos (sin categoría o costo, no toca).
function conPrecios<T extends Costos>(x: T, margenes: MargenCategoria[]): T {
  const c = costoEfectivo(x);
  const m = x.categoria ? margenSugerido(margenes, { categoria: x.categoria, es_fraccion: false, tipo_fraccion: null }) : null;
  if (!(c > 0) || m == null) return x;
  const pub = calcPublico(costoConImpuestos(c, impuestosDe(x)), m);
  return { ...x, precioPublico: String(pub), precioReventa: String(calcReventa(pub, pctReventa(x.categoria))) };
}

// Bloque plegable: abierto de entrada en gestión, cerrado en stock.
function Plegable({ titulo, abierto, children }: { titulo: string; abierto: boolean; children: ReactNode }) {
  return (
    <details open={abierto} className="group rounded-lg border border-line">
      <summary className="cursor-pointer select-none px-3 py-2 text-sm font-medium text-muted hover:text-accent">
        <span className="mr-1 inline-block transition-transform group-open:rotate-90">›</span>{titulo}
      </summary>
      <div className="space-y-4 px-3 pb-3 pt-1">{children}</div>
    </details>
  );
}

function Campo({ titulo, children, className = "" }: { titulo: string; children: ReactNode; className?: string }) {
  return <div className={className}><label className={label}>{titulo}</label>{children}</div>;
}

// ─── Fracción de venta (1 kg, 3 kg…) de un producto recién creado ─────────────
function FilaFraccion({ frac, idProductoPadre, sug, onGuardar, onEliminar }: {
  frac: Fraccion; idProductoPadre: number; sug: Sugerencia;
  onGuardar: (id: string, datos: Partial<Fraccion>) => void; onEliminar: (id: string) => void;
}) {
  const [f, setF] = useState(frac);
  const [guardando, setGuardando] = useState(false);
  const [err, setErr] = useState("");

  if (frac.guardada) {
    return (
      <div className="flex items-center justify-between rounded-lg border border-neutral-200 bg-neutral-50 px-4 py-2 text-sm">
        <span className="font-medium text-neutral-800">✓ {f.nombre}</span>
        <span className="text-xs text-neutral-600">{f.cantidad} · costo ${Number(f.costo).toLocaleString("es-AR")} · ${Number(f.precioPublico).toLocaleString("es-AR")}</span>
      </div>
    );
  }

  function cambiarCantidad(v: string) {
    const n = Number(v);
    const nombre = `${frac.nombre.split(" — ")[0]} — ${v || "?"} ${sug.tipoFraccion}`;
    if (!(n > 0) || !(sug.costoBolsa > 0)) return setF((x) => ({ ...x, cantidad: v, nombre }));
    // Mismo criterio que las presentaciones x1/x3/x5 y que el servidor: costo = Total Y de la bolsa / contenido × n; el precio no suma impuestos otra vez.
    const { costo: c, precio: pub } = presentacionFraccion(sug.margenes, { costoBolsa: sug.costoBolsa, contenidoBolsa: sug.contenidoBolsa, n, categoria: sug.categoria, tipo: sug.tipoFraccion, impuestos: sug, envases: sug.envases });
    setF((x) => ({ ...x, cantidad: v, nombre, costo: c.toFixed(2), precioPublico: pub ? String(pub) : x.precioPublico, precioReventa: pub ? String(calcReventa(pub, pctReventa(sug.categoria))) : x.precioReventa }));
  }

  async function guardar() {
    if (!f.nombre.trim() || !f.cantidad || !f.costo) return setErr("Nombre, cantidad y costo son requeridos");
    setGuardando(true); setErr("");
    const res = await fetch("/api/stock/nuevo", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fraccion: { nombre: f.nombre.trim(), cantidad: Number(f.cantidad), costo: Number(f.costo), precioPublico: Number(f.precioPublico) || 0, precioReventa: Number(f.precioReventa) || 0 },
        id_producto_padre: idProductoPadre,
      }),
    });
    const json = await res.json().catch(() => ({}));
    setGuardando(false);
    if (!res.ok) return setErr(json.error ?? "Error");
    onGuardar(frac.id, { ...f, id_producto: json.id_producto });
  }

  const num = (k: "costo" | "precioPublico" | "precioReventa") => (e: React.ChangeEvent<HTMLInputElement>) => setF((x) => ({ ...x, [k]: e.target.value }));
  return (
    <div className="space-y-3 rounded-lg border border-line bg-panel p-4">
      <div className="grid grid-cols-2 gap-3">
        <Campo titulo="Nombre de la fracción" className="col-span-2"><input className={inputCls} value={f.nombre} onChange={(e) => setF((x) => ({ ...x, nombre: e.target.value }))} /></Campo>
        <Campo titulo={`Cantidad (${sug.tipoFraccion})`}><input className={inputCls} type="number" min="0.01" step="0.01" value={f.cantidad} onChange={(e) => cambiarCantidad(e.target.value)} placeholder="ej: 1, 3, 5" /></Campo>
        <Campo titulo="Costo"><input className={inputCls} type="number" min="0" step="0.01" value={f.costo} onChange={num("costo")} /></Campo>
        <Campo titulo="Precio público"><input className={inputCls} type="number" min="0" step="0.01" value={f.precioPublico} onChange={num("precioPublico")} /></Campo>
        <Campo titulo="Precio reventa"><input className={inputCls} type="number" min="0" step="0.01" value={f.precioReventa} onChange={num("precioReventa")} /></Campo>
      </div>
      {err &&<p className="text-xs text-neutral-500">{err}</p>}
      <div className="flex gap-2">
        <button className="rounded-md bg-accent px-4 py-1.5 text-xs font-semibold text-accent-fg hover:bg-accent/90 disabled:opacity-40" onClick={guardar} disabled={guardando}>{guardando ? "Guardando…" : "Guardar fracción"}</button>
        <button className="rounded-md border border-line px-4 py-1.5 text-xs hover:bg-hover" onClick={() => onEliminar(frac.id)}>Quitar</button>
      </div>
    </div>
  );
}

// ─── Formulario ───────────────────────────────────────────────────────────────
export default function ProductoForm({ vista = "stock", idItem, nombreInicial = "", marcaInicial = "", costoInicial, puede = () => true, onListo, onCancelar, verMargenes = false }: Props) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const gestion = vista === "gestion";
  const verCostos = puede("productos.costos"), verPrecios = puede("productos.precios") || verCostos;

  const [d, setD] = useState(() => ({
    codigo: generarCodigo(), ean: "", nombre: nombreInicial, marca: marcaInicial, categoria: "", proveedor: "", seccion: "", descripcion: "", imagen: "",
    fraccionado: false, tipoFraccion: TIPO_FRACCION[1] as string, presentacion: "",
    stockInicial: "0", stockMinimo: "0", estado: "ACTIVO", visibleWeb: false,
    costoNeto: costoInicial ? String(costoInicial) : "",
    costoImp: costoInicial ? String(costoConImpuestos(costoInicial, { tiene_iva: true })) : "", descuento: "0",
    tieneIva: true, ivaPct: "21", percepcion: "0", retencion: "0", precioPublico: "", precioReventa: "",
    presX: [] as number[], // presentaciones x1/x3/x5 tildadas: se crean como hijas al guardar
  }));
  const set = <K extends keyof typeof d>(k: K, v: (typeof d)[K]) => setD((x) => ({ ...x, [k]: v }));

  const base = impuestosDe(d);
  const costo = costoEfectivo(d);
  const [margenes, setMargenes] = useState<MargenCategoria[]>([]);
  const [envases, setEnvases] = useState<Record<number, number>>({}); // Total Y actual de los envases de químicos (solo lectura)
  useEffect(() => {
    if (!verCostos) return;
    supabaseBrowser().from("precios").select("id_producto,costo_unitario").in("id_producto", IDS_ENVASES)
      .then((r) => setEnvases(Object.fromEntries((r.data ?? []).map((x) => [x.id_producto, Number(x.costo_unitario) || 0]))));
  }, [verCostos]);
  useEffect(() => {
    if (!verCostos) return;
    supabaseBrowser().from("margenes_categoria").select("categoria,presentacion,margen")
      .then((r) => {
        const m = (r.data ?? []).map((x) => ({ ...x, margen: Number(x.margen) }));
        setMargenes(m);
        setD((x) => (x.precioPublico ? x : conPrecios(x, m)));
      });
  }, [verCostos]);

  // Proveedores para el desplegable (se guarda productos.id_proveedor).
  const [proveedores, setProveedores] = useState<{ id_proveedor: number; razon_social: string }[]>([]);
  useEffect(() => {
    supabaseBrowser().from("proveedores").select("id_proveedor,razon_social").order("razon_social")
      .then((r) => setProveedores(r.data ?? []));
  }, []);

  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [creado, setCreado] = useState<ProductoCreado | null>(null);
  const [fracciones, setFracciones] = useState<Fraccion[]>([]);
  const [avisoFracc, setAvisoFracc] = useState("");
  // Percepción y retención: Sí/No explícito; con Sí el porcentaje es obligatorio (> 0). Con No vale 0.
  const [siPerc, setSiPerc] = useState(false);
  const [siRet, setSiRet] = useState(false);

  type CampoCosto = "costoNeto" | "costoImp" | "descuento" | "percepcion" | "retencion" | "tieneIva" | "ivaPct" | "categoria";
  function cambiarCosto<K extends CampoCosto>(campo: K, valor: (typeof d)[K]) {
    setD((x) => {
      const y = { ...x, [campo]: valor };
      if (campo === "costoImp") {
        const imp = Number(valor) || 0, desc = Number(y.descuento) || 0;
        y.costoNeto = imp > 0 && desc < 100 ? String(Math.round(costoSinImpuestos(imp, impuestosDe(y)) / (1 - desc / 100) * 100) / 100) : "";
      } else if (campo !== "categoria") {
        const c = costoEfectivo(y);
        y.costoImp = c > 0 ? String(costoConImpuestos(c, impuestosDe(y))) : "";
      }
      return conPrecios(y, margenes);
    });
  }
  const margenCategoria = d.categoria ? margenSugerido(margenes, { categoria: d.categoria, es_fraccion: false, tipo_fraccion: null }) : null;
  // Presentaciones x1, x3, x5 del producto principal: costo por unidad = costo ÷ contenido, y precio con el margen de
  // fracción de la categoría. Se recalculan en cada tecla (costo, contenido, categoría, nombre).
  const presentaciones = opcionesPresentacion(d.categoria, Number(d.presentacion)).map((n) => ({
    ...presentacionFraccion(margenes, { costoBolsa: costo, contenidoBolsa: Number(d.presentacion), n, categoria: d.categoria, tipo: d.tipoFraccion, impuestos: base, envases }),
    nombre: nombreHijo(d.nombre.trim() || "Producto", d.categoria, n, d.tipoFraccion),
  }));

  function salir(id?: number) {
    if (id != null && onListo) return onListo(id);
    if (id == null && onCancelar) return onCancelar();
    if (id == null) return router.back();
    startTransition(() => { router.push(idItem ? "/panel/mapeo" : "/panel/productos"); router.refresh(); });
  }

  async function guardar() {
    const falta = !d.nombre.trim() ? "El nombre es requerido" : !d.categoria ? "Elegí la categoría"
      : gestion && !d.codigo.trim() ? "Falta el código interno"
      : d.fraccionado && esQuimico(d.categoria) && d.tipoFraccion !== "litro" ? "Químicos: elegí la unidad litro (el contenido va en litros)"
      : verCostos && d.tieneIva && !(ALICUOTAS_IVA as readonly number[]).includes(Number(d.ivaPct)) ? "IVA en Sí: elegí la alícuota (10,5 / 21 / 27) o elegí No"
      : verCostos && siPerc && !(Number(d.percepcion) > 0) ? "Percepción en Sí: indicá el porcentaje (mayor a 0) o elegí No"
      : verCostos && siRet && !(Number(d.retencion) > 0) ? "Retención en Sí: indicá el porcentaje (mayor a 0) o elegí No"
      : verCostos && !(costo > 0) ? "Cargá el costo neto (sin IVA) o el costo con impuestos"
      : d.fraccionado && !(Number(d.presentacion) > 0) ? "Indicá la cantidad de la presentación"
      : d.visibleWeb && !(Number(d.precioPublico) > 0) ? "Cargá el precio público antes de dejarlo visible en la tienda" : "";
    if (falta) return setError(falta);
    setGuardando(true); setError("");
    const res = await fetch("/api/stock/nuevo", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        producto: {
          codigo_interno: d.codigo.trim(), codigo_ean: d.ean.trim() || null, nombre: d.nombre.trim(), marca: d.marca.trim() || null, categoria: d.categoria,
          es_fraccion: false, tipo_fraccion: d.fraccionado ? d.tipoFraccion : null, cantidad_fraccion: d.fraccionado ? Number(d.presentacion) : null,
          stock_minimo: Number(d.stockMinimo) || 0, stock_actual: Number(d.stockInicial) || 0, estado: d.estado, visible_web: d.visibleWeb,
          tiene_iva: d.tieneIva, iva_pct: base.iva_pct, costo_base: Number(d.costoNeto) > 0 ? Number(d.costoNeto) : null, percepcion_pct: base.percepcion_pct, retencion_pct: base.retencion_pct, descuento_pct: Number(d.descuento) || 0,
          descripcion: d.descripcion.trim() || null, imagen_url: d.imagen.trim() || null, seccion: d.seccion.trim() || null, id_proveedor: Number(d.proveedor) || null,
        },
        precios: { costo_unitario: totalYAlta({ costo_base: d.costoNeto, descuento_pct: d.descuento, iva_pct: base.iva_pct, percepcion_pct: base.percepcion_pct, retencion_pct: base.retencion_pct }, costo), precio_publico: Number(d.precioPublico) || 0, precio_reventa: Number(d.precioReventa) || 0 },
        id_item: idItem ?? null,
      }),
    });
    const json = await res.json().catch(() => ({}));
    setGuardando(false);
    if (!res.ok) return setError(json.error ?? "Error desconocido");
    if (!d.fraccionado) return salir(json.id_producto);
    // Presentaciones tildadas (x1/x3/x5): cada una se crea como producto hijo. Si una falla, las demás igual.
    setGuardando(true);
    const hijas: Fraccion[] = [], fallos: string[] = [];
    for (const p of presentaciones.filter((x) => d.presX.includes(x.n))) {
      const r = await fetch("/api/stock/nuevo", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fraccion: { nombre: p.nombre, cantidad: p.n, costo: p.costo, precioPublico: p.precio, precioReventa: p.reventa }, id_producto_padre: json.id_producto }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { fallos.push(`x${p.n}: ${j.error ?? r.status}`); continue; }
      hijas.push({ id: String(j.id_producto), nombre: p.nombre, cantidad: String(p.n), costo: String(p.costo), precioPublico: String(p.precio), precioReventa: String(p.reventa), guardada: true, id_producto: j.id_producto });
    }
    setGuardando(false);
    setFracciones(hijas);
    setAvisoFracc(fallos.length ? `No se guardaron: ${fallos.join("; ")}. Podés agregarlas abajo.` : "");
    setCreado({ id_producto: json.id_producto, nombre: d.nombre.trim(), costo_unitario: costo, cantidad_fraccion: Number(d.presentacion), tipo_fraccion: d.tipoFraccion });
  }

  if (creado) {
    const guardadas = fracciones.filter((f) => f.guardada).length;
    const sug: Sugerencia = { ...base, envases, costoBolsa: creado.costo_unitario, contenidoBolsa: creado.cantidad_fraccion, categoria: d.categoria, tipoFraccion: creado.tipo_fraccion, margenes };
    return (
      <div className="max-w-2xl space-y-4">
        <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-4">
          <p className="text-sm font-semibold text-neutral-800">✓ Producto creado: {creado.nombre}</p>
          <p className="mt-0.5 text-xs text-neutral-600">Presentación: {creado.cantidad_fraccion} {creado.tipo_fraccion} · Costo: ${creado.costo_unitario.toLocaleString("es-AR")}</p>
        </div>
        <section className={tarjeta}>
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Fracciones de venta</h2>
            <button className="rounded-md border border-accent px-3 py-1.5 text-xs font-semibold text-accent hover:bg-accent/10"
              onClick={() => setFracciones((p) => [...p, { id: Math.random().toString(36).slice(2), nombre: `${creado.nombre} — ${creado.tipo_fraccion}`, cantidad: "", costo: "", precioPublico: "", precioReventa: "", guardada: false }])}>
              + Agregar fracción
            </button>
          </div>
          {avisoFracc && <p className="text-xs text-neutral-500">{avisoFracc}</p>}
          {fracciones.length === 0 && <p className="text-sm text-muted">Todavía no hay fracciones. Agregá la primera (1 {creado.tipo_fraccion}, 3, 5…).</p>}
          <div className="space-y-3">
            {fracciones.map((f) => (
              <FilaFraccion key={f.id} frac={f} idProductoPadre={creado.id_producto} sug={sug}
                onGuardar={(id, datos) => setFracciones((p) => p.map((x) => (x.id === id ? { ...x, ...datos, guardada: true } : x)))}
                onEliminar={(id) => setFracciones((p) => p.filter((x) => x.id !== id))} />
            ))}
          </div>
        </section>
        <button className={btnPrimario} onClick={() => salir(creado.id_producto)}>
          {guardadas ? `Terminar (${guardadas} ${guardadas === 1 ? "fracción guardada" : "fracciones guardadas"})` : "Terminar sin fracciones"}
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-2xl space-y-6">
      <section className={tarjeta}>
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">Datos del producto</h2>
          {!gestion && <span suppressHydrationWarning className="rounded bg-hover px-2 py-1 font-mono text-xs text-muted">Código: {d.codigo}</span>}
        </div>
        <div className="grid grid-cols-1 gap-4">
          <Campo titulo="Nombre *" className="sm:col-span-2"><input className={inputCls} value={d.nombre} onChange={(e) => set("nombre", e.target.value)} placeholder="Nombre del producto" /></Campo>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Campo titulo="Categoría *">
              <select className={inputCls} value={d.categoria} onChange={(e) => cambiarCosto("categoria", e.target.value)} required>
                <option value="" disabled>Elegí la categoría…</option>
                {CATEGORIAS.map((c) => <option key={c}>{c}</option>)}
              </select>
            </Campo>
            <Campo titulo="Proveedor">
              <select className={inputCls} value={d.proveedor} onChange={(e) => set("proveedor", e.target.value)}>
                <option value="">Sin proveedor</option>
                {proveedores.map((p) => <option key={p.id_proveedor} value={p.id_proveedor}>{p.razon_social}</option>)}
              </select>
            </Campo>
            <Campo titulo="Sección"><input className={inputCls} value={d.seccion} onChange={(e) => set("seccion", e.target.value)} placeholder="Alimentos..." /></Campo>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Campo titulo="Marca"><input className={inputCls} value={d.marca} onChange={(e) => set("marca", e.target.value)} placeholder="Opcional" /></Campo>
            <Campo titulo="Código EAN"><input className={inputCls + " font-mono"} inputMode="numeric" value={d.ean} onChange={(e) => set("ean", e.target.value.replace(/s/g, ""))} placeholder="Opcional" /></Campo>
            {gestion && <Campo titulo="Código interno *"><input suppressHydrationWarning className={inputCls + " font-mono"} value={d.codigo} onChange={(e) => set("codigo", e.target.value)} /></Campo>}
          </div>
          <Campo titulo="Stock inicial"><input className={inputCls} type="number" min="0" step="any" value={d.stockInicial} onChange={(e) => set("stockInicial", e.target.value)} /></Campo>
        </div>
        <label className="flex cursor-pointer items-center gap-2 text-sm mt-4">
          <input type="checkbox" className="accent-accent" checked={d.fraccionado} onChange={(e) => set("fraccionado", e.target.checked)} />
          ¿Se vende fraccionado?
        </label>
        {d.fraccionado && (
          <div className="grid grid-cols-2 gap-4 rounded-lg border border-accent/30 bg-accent/5 p-3 mt-2">
            <Campo titulo="Contenido de la bolsa / bidón *"><input className={inputCls} type="number" min="0.01" step="0.01" value={d.presentacion} onChange={(e) => set("presentacion", e.target.value)} placeholder="ej: 15" /></Campo>
            <Campo titulo="Unidad">
              <select className={inputCls} value={d.tipoFraccion} onChange={(e) => set("tipoFraccion", e.target.value)}>
                {TIPO_FRACCION.map((t) => <option key={t}>{t}</option>)}
              </select>
            </Campo>
            <div className="col-span-2 p-2 bg-panel rounded border border-line">
              <p className="text-xs font-medium text-muted mb-2">Presentaciones: tildá las que quieras y se crean como productos al guardar.</p>
              <div className="space-y-1">
                {presentaciones.map((p) => (
                  <label key={p.n} className="grid cursor-pointer grid-cols-[auto_1fr_auto] items-center gap-3 text-xs">
                    <input type="checkbox" className="accent-accent" checked={d.presX.includes(p.n)}
                      onChange={(e) => set("presX", e.target.checked ? [...d.presX, p.n] : d.presX.filter((x) => x !== p.n))} />
                    <span className="truncate font-medium">{p.nombre}</span>
                    <span className="font-mono text-muted">
                      {verCostos && `costo ${p.costo > 0 ? `$${p.costo.toLocaleString("es-AR")}` : "—"}`}
                      {verPrecios && ` · ${p.precio > 0 ? `$${p.precio.toLocaleString("es-AR")} · reventa $${p.reventa.toLocaleString("es-AR")}` : "sin precio"}`}
                    </span>
                  </label>
                ))}
              </div>
            </div>
          </div>
        )}
      </section>

      {verPrecios && (
        <section className={tarjeta}>
          <h2 className="text-sm font-semibold">Costos e Impuestos</h2>
          {verCostos && (
            <>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Campo titulo="Costo s/IVA *"><input className={inputCls} type="number" min="0" step="0.01" value={d.costoNeto} onChange={(e) => cambiarCosto("costoNeto", e.target.value)} placeholder="0.00" /></Campo>
                <Campo titulo="Costo c/IVA *"><input className={inputCls} type="number" min="0" step="0.01" value={d.costoImp} onChange={(e) => cambiarCosto("costoImp", e.target.value)} placeholder="0.00" /></Campo>
              </div>
              <div className="grid grid-cols-2 items-end gap-4 sm:grid-cols-4">
                <Campo titulo="IVA">
                  <div className="flex gap-2">
                    <select className={inputCls} value={d.tieneIva ? "si" : "no"} onChange={(e) => cambiarCosto("tieneIva", e.target.value === "si")}><option value="no">No</option><option value="si">Sí</option></select>
                    {d.tieneIva && <select className={inputCls} value={d.ivaPct} onChange={(e) => cambiarCosto("ivaPct", e.target.value)}>{ALICUOTAS_IVA.map((a) => <option key={a} value={a}>{String(a).replace(".", ",")}%</option>)}</select>}
                  </div>
                </Campo>
                <Campo titulo="Percepción">
                  <div className="flex gap-2">
                    <select className={inputCls} value={siPerc ? "si" : "no"} onChange={(e) => { const si = e.target.value === "si"; setSiPerc(si); if (!si) cambiarCosto("percepcion", "0"); }}><option value="no">No</option><option value="si">Sí</option></select>
                    {siPerc && <input className={inputCls} type="number" min="0" step="any" placeholder="%" value={d.percepcion} onChange={(e) => cambiarCosto("percepcion", e.target.value)} />}
                  </div>
                </Campo>
                <Campo titulo="Retención">
                  <div className="flex gap-2">
                    <select className={inputCls} value={siRet ? "si" : "no"} onChange={(e) => { const si = e.target.value === "si"; setSiRet(si); if (!si) cambiarCosto("retencion", "0"); }}><option value="no">No</option><option value="si">Sí</option></select>
                    {siRet && <input className={inputCls} type="number" min="0" step="any" placeholder="%" value={d.retencion} onChange={(e) => cambiarCosto("retencion", e.target.value)} />}
                  </div>
                </Campo>
                <Campo titulo="Descuento %"><input className={inputCls} type="number" min="0" max="100" step="any" value={d.descuento} onChange={(e) => cambiarCosto("descuento", e.target.value)} /></Campo>
              </div>
              <p className="text-xs text-muted">
                Cálculo bidireccional automático basado en IVA, percepción, retención y descuento.
                {Number(d.descuento) > 0 && costo > 0 && <> Costo neto con descuento: <b>${costo.toLocaleString("es-AR")}</b>.</>}
              </p>
            </>
          )}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 mt-4">
            <Campo titulo="Precio público">
              <input className={inputCls} type="number" min="0" step="0.01" value={d.precioPublico} onChange={(e) => set("precioPublico", e.target.value)} placeholder="0.00" />
              {verCostos && verMargenes && <span className="mt-1 block text-xs text-muted">Margen {margenTexto(Number(d.precioPublico), costo, base)}</span>}
            </Campo>
            <Campo titulo="Precio reventa">
              <input className={inputCls} type="number" min="0" step="0.01" value={d.precioReventa} onChange={(e) => set("precioReventa", e.target.value)} placeholder="0.00" />
              {verCostos && verMargenes && <span className="mt-1 block text-xs text-muted">Margen {margenTexto(Number(d.precioReventa), costo, base)}</span>}
            </Campo>
          </div>
          {verCostos && (
            <p className="text-xs text-muted mt-2">
              {!d.categoria ? "Elegí la categoría para calcular el precio automáticamente."
                : margenCategoria == null ? `No hay margen cargado para ${d.categoria}: cargá los precios a mano.`
                : `Calculados automáticamente según ${d.categoria}${verMargenes ? ` (margen ${margenCategoria}%)` : ""} sobre el costo con impuestos; reventa al ${pctReventa(d.categoria)}% del público.`}
            </p>
          )}
        </section>
      )}

      <section className={tarjeta}>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {puede("productos.stock") && <Campo titulo="Stock mínimo"><input className={inputCls} type="number" min="0" step="any" value={d.stockMinimo} onChange={(e) => set("stockMinimo", e.target.value)} /></Campo>}
          {puede("productos.publicar") && (
            <Campo titulo="Estado">
              <select className={inputCls} value={d.estado} onChange={(e) => set("estado", e.target.value)}><option>ACTIVO</option><option>INACTIVO</option></select>
            </Campo>
          )}
          <Campo titulo="Descripción" className="sm:col-span-2"><textarea className={inputCls} rows={2} value={d.descripcion} onChange={(e) => set("descripcion", e.target.value)} placeholder="Opcional, se muestra en la tienda" /></Campo>
        </div>
        <div className="grid grid-cols-1 items-end gap-4 sm:grid-cols-[auto_1fr] mt-4">
          {puede("productos.publicar") && (
            <label className="flex cursor-pointer items-center gap-2 whitespace-nowrap pb-2 text-sm">
              <input type="checkbox" className="accent-accent" checked={d.visibleWeb} onChange={(e) => set("visibleWeb", e.target.checked)} /> Visible en la tienda
            </label>
          )}
          {puede("productos.imagen") && <Campo titulo="URL de imagen"><input className={inputCls} value={d.imagen} onChange={(e) => set("imagen", e.target.value)} placeholder="https://…" /></Campo>}
        </div>
      </section>

      {error && <p className="text-sm text-neutral-500">{error}</p>}
      <div className="flex gap-3">
        <button className={btnSecundario} onClick={() => salir()}>Cancelar</button>
        <button className={btnPrimario} onClick={guardar} disabled={guardando}>
          {guardando ? "Guardando…" : "Guardar producto"}
        </button>
      </div>
    </div>
  );
}
