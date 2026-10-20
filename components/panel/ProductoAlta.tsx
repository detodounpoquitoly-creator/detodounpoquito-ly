"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

const CATEGORIAS = ["ARTÍCULOS", "ALIMENTOS", "QUÍMICOS"] as const;
const TIPO_FRACCION = ["unidad", "kg", "litro"] as const;
const ESTADOS = ["ACTIVO", "INACTIVO"] as const;

type Props = {
  idItem?: number;
  nombreInicial?: string;
  marcaInicial?: string;
};

const label = "block text-xs font-medium text-muted mb-1";
const inputCls = "w-full rounded-md border border-line bg-panel px-3 py-2 text-sm outline-none focus:border-accent";
const selectCls = inputCls;

function calcMargen(costo: number, precio: number): string {
  if (!costo || !precio) return "0.00";
  return (((precio - costo) / costo) * 100).toFixed(2);
}

function generarCodigo(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(4)))
    .map((b) => b.toString(16).padStart(2, "0").toUpperCase())
    .join("");
}

export default function ProductoAlta({ idItem, nombreInicial = "", marcaInicial = "" }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");

  // Producto
  const [nombre, setNombre] = useState(nombreInicial);
  const [marca, setMarca] = useState(marcaInicial);
  const [categoria, setCategoria] = useState<string>(CATEGORIAS[0]);
  const [esFraccion, setEsFraccion] = useState(false);
  const [tipoFraccion, setTipoFraccion] = useState<string>(TIPO_FRACCION[0]);
  const [stockMinimo, setStockMinimo] = useState("0");
  const [estado, setEstado] = useState<string>(ESTADOS[0]);
  const [visibleWeb, setVisibleWeb] = useState(false);
  const [tieneIva, setTieneIva] = useState(true);
  const [descripcion, setDescripcion] = useState("");

  // Precios
  const [costo, setCosto] = useState("");
  const [precioPublico, setPrecioPublico] = useState("");
  const [precioReventa, setPrecioReventa] = useState("");

  const margenPublico = calcMargen(Number(costo), Number(precioPublico));
  const margenReventa = calcMargen(Number(costo), Number(precioReventa));

  async function guardar() {
    setError("");
    if (!nombre.trim()) { setError("El nombre es requerido"); return; }
    if (!costo || Number(costo) <= 0) { setError("El costo debe ser mayor a 0"); return; }

    const codigoInterno = generarCodigo();

    const res = await fetch("/api/stock/nuevo", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        producto: {
          codigo_interno: codigoInterno,
          nombre: nombre.trim(),
          marca: marca.trim() || null,
          categoria,
          es_fraccion: esFraccion,
          tipo_fraccion: esFraccion ? tipoFraccion : null,
          stock_minimo: Number(stockMinimo) || 0,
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
    if (!res.ok) { setError(json.error ?? "Error desconocido"); return; }

    // Volver al mapeo si viene de un ítem, si no al stock
    startTransition(() => {
      router.push(idItem ? "/panel/mapeo" : "/panel/stock");
      router.refresh();
    });
  }

  return (
    <div className="max-w-2xl space-y-6">
      {/* Datos básicos */}
      <section className="rounded-xl border border-line bg-panel p-5 space-y-4">
        <h2 className="font-semibold text-sm">Datos del producto</h2>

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
            <select className={selectCls} value={categoria} onChange={(e) => setCategoria(e.target.value)}>
              {CATEGORIAS.map((c) => <option key={c}>{c}</option>)}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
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
        </div>

        <div className="flex flex-wrap gap-4">
          <label className="flex items-center gap-2 text-sm cursor-pointer">
            <input type="checkbox" className="accent-accent" checked={esFraccion} onChange={(e) => setEsFraccion(e.target.checked)} />
            Es producto fraccionado
          </label>
          {esFraccion && (
            <select className="rounded-md border border-line bg-panel px-3 py-1.5 text-sm outline-none focus:border-accent" value={tipoFraccion} onChange={(e) => setTipoFraccion(e.target.value)}>
              {TIPO_FRACCION.map((t) => <option key={t}>{t}</option>)}
            </select>
          )}
          <label className="flex items-center gap-2 text-sm cursor-pointer">
            <input type="checkbox" className="accent-accent" checked={tieneIva} onChange={(e) => setTieneIva(e.target.checked)} />
            Tiene IVA
          </label>
          <label className="flex items-center gap-2 text-sm cursor-pointer">
            <input type="checkbox" className="accent-accent" checked={visibleWeb} onChange={(e) => setVisibleWeb(e.target.checked)} />
            Visible en la tienda
          </label>
        </div>

        <div>
          <label className={label}>Descripción</label>
          <textarea className={inputCls} rows={2} value={descripcion} onChange={(e) => setDescripcion(e.target.value)} placeholder="Descripción opcional para la tienda" />
        </div>
      </section>

      {/* Precios */}
      <section className="rounded-xl border border-line bg-panel p-5 space-y-4">
        <h2 className="font-semibold text-sm">Precios</h2>

        <div className="grid grid-cols-3 gap-4">
          <div>
            <label className={label}>Costo *</label>
            <input className={inputCls} type="number" min="0" step="0.01" value={costo} onChange={(e) => setCosto(e.target.value)} placeholder="0.00" />
          </div>
        </div>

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
          onClick={guardar}
          disabled={pending}
        >
          {pending ? "Guardando…" : idItem ? "Guardar y vincular ítem" : "Guardar producto"}
        </button>
        <button
          className="rounded-md border border-line px-5 py-2 text-sm font-semibold hover:bg-hover"
          onClick={() => router.back()}
          disabled={pending}
        >
          Cancelar
        </button>
      </div>
    </div>
  );
}
