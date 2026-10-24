"use client";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/client";
import { costoConImpuestos, margenSugerido, pctReventa, precioPublico as calcPublico, precioReventa as calcReventa, type MargenCategoria } from "@/lib/reglas-precios";

const CATEGORIAS = ["ARTÍCULOS", "ALIMENTOS", "QUÍMICOS"] as const;
const TIPO_FRACCION = ["unidad", "kg", "litro"] as const;
const ESTADOS = ["ACTIVO", "INACTIVO"] as const;

type Props = {
  idItem?: number;
  nombreInicial?: string;
  marcaInicial?: string;
  costoInicial?: number;
};

type ProductoCreado = {
  id_producto: number;
  nombre: string;
  costo_unitario: number;
  cantidad_fraccion: number | null;
  tipo_fraccion: string | null;
};

type Fraccion = {
  id: string; // temp key
  nombre: string;
  cantidad: string;
  costo: string;
  precioPublico: string;
  precioReventa: string;
  guardada: boolean;
  id_producto?: number;
};

const label = "block text-xs font-medium text-muted mb-1";
const inputCls = "w-full rounded-md border border-line bg-panel px-3 py-2 text-sm outline-none focus:border-accent";
const selectCls = inputCls;

// Margen sobre el costo con impuestos (lib/reglas-precios.ts), la misma base que usa el resto del panel.
function calcMargen(costo: number, precio: number, tieneIva: boolean): string {
  const base = costoConImpuestos(costo, { tiene_iva: tieneIva });
  if (!base || !precio) return "0.00";
  return (((precio - base) / base) * 100).toFixed(2);
}

// Datos del padre para sugerir costo y precio de cada fracción.
type Sugerencia = { costoUnidad: number; tieneIva: boolean; categoria: string; tipoFraccion: string; margenes: MargenCategoria[] };

function generarCodigo(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(4)))
    .map((b) => b.toString(16).padStart(2, "0").toUpperCase())
    .join("");
}

// ─── Formulario de fracción individual ───────────────────────────────────────
function FilaFraccion({
  frac,
  idProductoPadre,
  sug,
  onGuardar,
  onEliminar,
}: {
  frac: Fraccion;
  idProductoPadre: number;
  sug: Sugerencia;
  onGuardar: (id: string, datos: Partial<Fraccion> & { id_producto?: number }) => void;
  onEliminar: (id: string) => void;
}) {
  const [nombre, setNombre] = useState(frac.nombre);
  const [cantidad, setCantidad] = useState(frac.cantidad);
  const [costo, setCosto] = useState(frac.costo);
  const [precioPublico, setPrecioPublico] = useState(frac.precioPublico);
  const [precioReventa, setPrecioReventa] = useState(frac.precioReventa);
  const [guardando, setGuardando] = useState(false);
  const [err, setErr] = useState("");

  if (frac.guardada) {
    return (
      <div className="rounded-lg border border-green-200 bg-green-50 px-4 py-2 text-sm flex items-center justify-between">
        <span className="font-medium text-green-800">✓ {nombre}</span>
        <span className="text-xs text-green-600">{cantidad} · costo ${Number(costo).toLocaleString("es-AR")}</span>
      </div>
    );
  }

  // Costo = costo del padre por unidad × cantidad; precio con el margen x1/x3/x5 (o el del tipo) sobre el costo con impuestos.
  function cambiarCantidad(v: string) {
    setCantidad(v);
    const n = Number(v);
    if (!(n > 0) || !(sug.costoUnidad > 0)) return;
    const c = Math.round(sug.costoUnidad * n * 100) / 100;
    setCosto(c.toFixed(2));
    const m = margenSugerido(sug.margenes, { categoria: sug.categoria, es_fraccion: true, tipo_fraccion: sug.tipoFraccion, cantidad_fraccion: n });
    if (m == null) return;
    const pub = calcPublico(costoConImpuestos(c, { tiene_iva: sug.tieneIva }), m);
    setPrecioPublico(String(pub));
    setPrecioReventa(String(calcReventa(pub, pctReventa(sug.categoria))));
  }

  async function guardar() {
    if (!nombre.trim() || !cantidad || !costo) { setErr("Nombre, cantidad y costo son requeridos"); return; }
    setGuardando(true); setErr("");
    const res = await fetch("/api/stock/nuevo", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fraccion: {
          nombre: nombre.trim(),
          cantidad: Number(cantidad),
          costo: Number(costo),
          precioPublico: Number(precioPublico) || 0,
          precioReventa: Number(precioReventa) || 0,
        },
        id_fraccion_temp: frac.id,
        id_producto_padre: idProductoPadre,
      }),
    });
    const json = await res.json();
    if (!res.ok) { setErr(json.error ?? "Error"); setGuardando(false); return; }
    onGuardar(frac.id, { nombre, cantidad, costo, id_producto: json.id_producto });
  }

  return (
    <div className="rounded-lg border border-line bg-panel p-4 space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <div className="col-span-2">
          <label className={label}>Nombre de la fracción</label>
          <input className={inputCls} value={nombre} onChange={(e) => setNombre(e.target.value)} />
        </div>
        <div>
          <label className={label}>Cantidad</label>
          <input className={inputCls} type="number" min="0.01" step="0.01" value={cantidad}
            onChange={(e) => cambiarCantidad(e.target.value)} placeholder="ej: 1, 3, 5" />
        </div>
        <div>
          <label className={label}>Costo unitario</label>
          <input className={inputCls} type="number" min="0" step="0.01" value={costo}
            onChange={(e) => setCosto(e.target.value)} />
        </div>
        <div>
          <label className={label}>Precio público</label>
          <input className={inputCls} type="number" min="0" step="0.01" value={precioPublico}
            onChange={(e) => setPrecioPublico(e.target.value)} placeholder="0.00" />
        </div>
        <div>
          <label className={label}>Precio reventa</label>
          <input className={inputCls} type="number" min="0" step="0.01" value={precioReventa}
            onChange={(e) => setPrecioReventa(e.target.value)} placeholder="0.00" />
        </div>
      </div>
      {err && <p className="text-xs text-red-500">{err}</p>}
      <div className="flex gap-2">
        <button
          className="rounded-md bg-accent px-4 py-1.5 text-xs font-semibold text-white hover:bg-accent/90 disabled:opacity-40"
          onClick={guardar} disabled={guardando}
        >{guardando ? "Guardando…" : "Guardar fracción"}</button>
        <button className="rounded-md border border-line px-4 py-1.5 text-xs hover:bg-hover"
          onClick={() => onEliminar(frac.id)}>Quitar</button>
      </div>
    </div>
  );
}

// ─── Formulario principal ─────────────────────────────────────────────────────
export default function ProductoAlta({ idItem, nombreInicial = "", marcaInicial = "", costoInicial }: Props) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);

  // Fase 1: datos del producto base
  const [codigoPreview] = useState(generarCodigo);
  const [nombre, setNombre] = useState(nombreInicial);
  const [marca, setMarca] = useState(marcaInicial);
  // Sin categoría por defecto: antes quedaba ARTÍCULOS y alimentos/químicos se cargaban con el margen equivocado.
  const [categoria, setCategoria] = useState<string>("");
  const [esFraccionado, setEsFraccionado] = useState(false);
  const [tipoFraccion, setTipoFraccion] = useState<string>(TIPO_FRACCION[0]);
  const [cantidadPresentacion, setCantidadPresentacion] = useState("");
  const [stockMinimo, setStockMinimo] = useState("0");
  const [stockInicial, setStockInicial] = useState("0");
  const [estado, setEstado] = useState<string>(ESTADOS[0]);
  const [visibleWeb, setVisibleWeb] = useState(false);
  const [tieneIva, setTieneIva] = useState(true);
  const [descripcion, setDescripcion] = useState("");

  // Precios base — costoInicial viene del ítem del comprobante si se viene desde mapeo
  const [costo, setCosto] = useState(costoInicial ? String(costoInicial) : "");
  const [precioPublico, setPrecioPublico] = useState("");
  const [precioReventa, setPrecioReventa] = useState("");
  const margenPublico = calcMargen(Number(costo), Number(precioPublico), tieneIva);
  const margenReventa = calcMargen(Number(costo), Number(precioReventa), tieneIva);
  const [margenes, setMargenes] = useState<MargenCategoria[]>([]);
  useEffect(() => {
    supabaseBrowser().from("margenes_categoria").select("categoria,presentacion,margen")
      .then((r) => setMargenes((r.data ?? []).map((m) => ({ ...m, margen: Number(m.margen) }))));
  }, []);

  // Fase 2: fracciones (solo si esFraccionado)
  const [productoCreado, setProductoCreado] = useState<ProductoCreado | null>(null);
  const [fracciones, setFracciones] = useState<Fraccion[]>([]);

  function agregarFraccion() {
    if (!productoCreado) return;
    const cantNum = Number(cantidadPresentacion) || 1;
    const costoFrac = Number(costo) ? (Number(costo) / cantNum) : 0;
    const id = Math.random().toString(36).slice(2);
    const tipoLabel = tipoFraccion;
    setFracciones((prev) => [
      ...prev,
      {
        id,
        nombre: `${productoCreado.nombre} — ${tipoLabel}`,
        cantidad: "",
        costo: costoFrac ? costoFrac.toFixed(2) : "",
        precioPublico: "",
        precioReventa: "",
        guardada: false,
      },
    ]);
  }

  function onFraccionGuardada(id: string, datos: Partial<Fraccion> & { id_producto?: number }) {
    setFracciones((prev) => prev.map((f) => f.id === id ? { ...f, ...datos, guardada: true } : f));
  }

  function onFraccionEliminar(id: string) {
    setFracciones((prev) => prev.filter((f) => f.id !== id));
  }

  // Precio público y reventa con la regla de la categoría (lib/reglas-precios.ts).
  function sugerirPrecio() {
    const m = margenSugerido(margenes, { categoria, es_fraccion: false, tipo_fraccion: null });
    if (m == null) { setError(`No hay margen cargado para ${categoria}`); return; }
    const pub = calcPublico(costoConImpuestos(Number(costo), { tiene_iva: tieneIva }), m);
    setPrecioPublico(String(pub));
    setPrecioReventa(String(calcReventa(pub, pctReventa(categoria))));
  }

  async function guardarProducto() {
    setError(""); setGuardando(true);
    if (!nombre.trim()) { setError("El nombre es requerido"); setGuardando(false); return; }
    if (!categoria) { setError("Elegí la categoría"); setGuardando(false); return; }
    if (!costo || Number(costo) <= 0) { setError("El costo debe ser mayor a 0"); setGuardando(false); return; }
    if (esFraccionado && !cantidadPresentacion) { setError("Indicá la cantidad de la presentación"); setGuardando(false); return; }

    const res = await fetch("/api/stock/nuevo", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        producto: {
          codigo_interno: codigoPreview,
          nombre: nombre.trim(),
          marca: marca.trim() || null,
          categoria,
          es_fraccion: false,
          tipo_fraccion: esFraccionado ? tipoFraccion : null,
          cantidad_fraccion: esFraccionado ? Number(cantidadPresentacion) : null,
          stock_minimo: Number(stockMinimo) || 0,
          stock_actual: Number(stockInicial) || 0,
          estado,
          visible_web: visibleWeb,
          tiene_iva: tieneIva,
          descripcion: descripcion.trim() || null,
        },
        precios: {
          costo_unitario: Number(costo),
          margen_publico: Number(margenPublico),
          precio_publico: Number(precioPublico) || 0,
          margen_reventa: Number(margenReventa),
          precio_reventa: Number(precioReventa) || 0,
        },
        id_item: idItem ?? null,
      }),
    });

    const json = await res.json();
    setGuardando(false);
    if (!res.ok) { setError(json.error ?? "Error desconocido"); return; }

    if (esFraccionado) {
      setProductoCreado({
        id_producto: json.id_producto,
        nombre: nombre.trim(),
        costo_unitario: Number(costo),
        cantidad_fraccion: Number(cantidadPresentacion),
        tipo_fraccion: tipoFraccion,
      });
    } else {
      startTransition(() => {
        router.push(idItem ? "/panel/mapeo" : "/panel/stock");
        router.refresh();
      });
    }
  }

  function terminar() {
    startTransition(() => {
      router.push(idItem ? "/panel/mapeo" : "/panel/stock");
      router.refresh();
    });
  }

  // ── FASE 2: agregar fracciones ──────────────────────────────────────────────
  if (productoCreado) {
    return (
      <div className="max-w-2xl space-y-4">
        <div className="rounded-xl border border-green-200 bg-green-50 p-4">
          <p className="text-sm font-semibold text-green-800">✓ Producto creado: {productoCreado.nombre}</p>
          <p className="text-xs text-green-600 mt-0.5">
            Presentación: {productoCreado.cantidad_fraccion} {productoCreado.tipo_fraccion} · Costo: ${Number(productoCreado.costo_unitario).toLocaleString("es-AR")}
          </p>
        </div>

        <div className="rounded-xl border border-line bg-panel p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold text-sm">Fracciones de venta</h2>
            <button
              className="rounded-md border border-accent text-accent px-3 py-1.5 text-xs font-semibold hover:bg-accent/10"
              onClick={agregarFraccion}
            >+ Agregar fracción</button>
          </div>

          {fracciones.length === 0 && (
            <p className="text-sm text-muted">Todavía no hay fracciones. Presioná "+ Agregar fracción" para crear la primera.</p>
          )}

          <div className="space-y-3">
            {fracciones.map((f) => (
              <FilaFraccion
                key={f.id}
                frac={f}
                idProductoPadre={productoCreado.id_producto}
                sug={{
                  costoUnidad: productoCreado.costo_unitario / (Number(productoCreado.cantidad_fraccion) || 1),
                  tieneIva, categoria, tipoFraccion: productoCreado.tipo_fraccion ?? "", margenes,
                }}
                onGuardar={onFraccionGuardada}
                onEliminar={onFraccionEliminar}
              />
            ))}
          </div>
        </div>

        <button
          className="rounded-md bg-accent px-5 py-2 text-sm font-semibold text-white hover:bg-accent/90"
          onClick={terminar}
        >
          {fracciones.filter((f) => f.guardada).length > 0
            ? `Terminar (${fracciones.filter((f) => f.guardada).length} fracción/es guardada/s)`
            : "Terminar sin fracciones"}
        </button>
      </div>
    );
  }

  // ── FASE 1: datos del producto base ────────────────────────────────────────
  return (
    <div className="max-w-2xl space-y-6">
      {/* Datos básicos */}
      <section className="rounded-xl border border-line bg-panel p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold text-sm">Datos del producto</h2>
          <span className="text-xs text-muted font-mono bg-hover px-2 py-1 rounded">Código: {codigoPreview}</span>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div className="col-span-2">
            <label className={label}>Nombre *</label>
            <input className={inputCls} value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Nombre del producto" />
          </div>
          <div>
            <label className={label}>Marca</label>
            <input className={inputCls} value={marca} onChange={(e) => setMarca(e.target.value)} placeholder="Marca (opcional)" />
          </div>
          <div>
            <label className={label}>Categoría *</label>
            <select className={selectCls} value={categoria} onChange={(e) => setCategoria(e.target.value)} required>
              <option value="" disabled>Elegí la categoría…</option>
              {CATEGORIAS.map((c) => <option key={c}>{c}</option>)}
            </select>
          </div>
          <div>
            <label className={label}>Estado</label>
            <select className={selectCls} value={estado} onChange={(e) => setEstado(e.target.value)}>
              {ESTADOS.map((e) => <option key={e}>{e}</option>)}
            </select>
          </div>
          <div>
            <label className={label}>Stock mínimo</label>
            <input className={inputCls} type="number" min="0" value={stockMinimo} onChange={(e) => setStockMinimo(e.target.value)} />
          </div>
          <div>
            <label className={label}>Stock inicial</label>
            <input className={inputCls} type="number" min="0" value={stockInicial} onChange={(e) => setStockInicial(e.target.value)} />
          </div>
        </div>

        <div className="flex flex-wrap gap-4">
          <label className="flex items-center gap-2 text-sm cursor-pointer">
            <input type="checkbox" className="accent-accent" checked={visibleWeb} onChange={(e) => setVisibleWeb(e.target.checked)} />
            Visible en la tienda
          </label>
          <label className="flex items-center gap-2 text-sm cursor-pointer">
            <input type="checkbox" className="accent-accent" checked={esFraccionado} onChange={(e) => setEsFraccionado(e.target.checked)} />
            Se vende fraccionado
          </label>
        </div>

        {esFraccionado && (
          <div className="grid grid-cols-2 gap-4 rounded-lg border border-accent/30 bg-accent/5 p-3">
            <div>
              <label className={label}>Cantidad de esta presentación *</label>
              <input className={inputCls} type="number" min="0.01" step="0.01" value={cantidadPresentacion}
                onChange={(e) => setCantidadPresentacion(e.target.value)} placeholder="ej: 15, 20, 22" />
            </div>
            <div>
              <label className={label}>Unidad</label>
              <select className={selectCls} value={tipoFraccion} onChange={(e) => setTipoFraccion(e.target.value)}>
                {TIPO_FRACCION.map((t) => <option key={t}>{t}</option>)}
              </select>
            </div>
            <p className="col-span-2 text-xs text-muted">
              Al guardar podrás agregar las fracciones de venta (1kg, 3kg, 5kg…)
            </p>
          </div>
        )}

        <div>
          <label className={label}>Descripción</label>
          <textarea className={inputCls} rows={2} value={descripcion} onChange={(e) => setDescripcion(e.target.value)} placeholder="Descripción opcional para la tienda" />
        </div>
      </section>

      {/* Precios */}
      <section className="rounded-xl border border-line bg-panel p-5 space-y-4">
        <h2 className="font-semibold text-sm">Precios</h2>

        <div className="grid grid-cols-3 gap-4 items-end">
          <div>
            <label className={label}>Costo neto (sin IVA) *</label>
            <input className={inputCls} type="number" min="0" step="0.01" value={costo} onChange={(e) => setCosto(e.target.value)} placeholder="0.00" />
          </div>
          <label className="flex items-center gap-2 text-sm cursor-pointer pb-2" title="Desmarcar solo si el producto no paga IVA (exento o factura sin IVA discriminado)">
            <input type="checkbox" className="accent-accent" checked={tieneIva} onChange={(e) => setTieneIva(e.target.checked)} />
            Paga IVA 21%
          </label>
          <button type="button" onClick={sugerirPrecio} disabled={!categoria || !(Number(costo) > 0)}
            className="mb-1 rounded-md border border-accent px-3 py-2 text-xs font-semibold text-accent hover:bg-accent/10 disabled:opacity-40">
            Calcular precio
          </button>
        </div>
        <p className="text-xs text-muted">El precio se calcula sobre el costo con IVA, con el margen de la categoría (como la planilla Prod).</p>

        <div className="grid grid-cols-3 gap-4">
          <div>
            <label className={label}>Precio público</label>
            <input className={inputCls} type="number" min="0" step="0.01" value={precioPublico} onChange={(e) => setPrecioPublico(e.target.value)} placeholder="0.00" />
          </div>
          <div>
            <label className={label}>Margen público</label>
            <div className={`${inputCls} text-muted bg-hover`}>{margenPublico}%</div>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-4">
          <div>
            <label className={label}>Precio reventa</label>
            <input className={inputCls} type="number" min="0" step="0.01" value={precioReventa} onChange={(e) => setPrecioReventa(e.target.value)} placeholder="0.00" />
          </div>
          <div>
            <label className={label}>Margen reventa</label>
            <div className={`${inputCls} text-muted bg-hover`}>{margenReventa}%</div>
          </div>
        </div>
      </section>

      {error && <p className="text-sm text-red-500">{error}</p>}

      <div className="flex gap-3">
        <button
          className="rounded-md bg-accent px-5 py-2 text-sm font-semibold text-white hover:bg-accent/90 disabled:opacity-40"
          onClick={guardarProducto}
          disabled={guardando}
        >
          {guardando ? "Guardando…" : esFraccionado ? "Guardar y agregar fracciones" : idItem ? "Guardar y vincular ítem" : "Guardar producto"}
        </button>
        <button
          className="rounded-md border border-line px-5 py-2 text-sm font-semibold hover:bg-hover"
          onClick={() => router.back()}
          disabled={guardando}
        >
          Cancelar
        </button>
      </div>
    </div>
  );
}
