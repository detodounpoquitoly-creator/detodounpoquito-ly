"use client";
import { useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import BuscadorProducto from "@/components/panel/BuscadorProducto";
import { supabaseBrowser } from "@/lib/supabase/client";

export type ItemSinVincular = {
  id_item: number;
  descripcion_original: string;
  codigo_proveedor: string | null;
  cantidad: string;
  precio_unitario: string;
  importe_total: string;
  tipo_comprobante: string;
  numero_comprobante: string;
  fecha_comprobante: string;
  razon_social: string;
  id_proveedor: number;
  repeticiones?: number; // cuántos ítems comparte esta descripción+proveedor
};

export type Producto = {
  id_producto: number;
  codigo_interno: string;
  nombre: string;
  categoria: string | null;
  estado?: string | null;
};

type Estado = "pendiente" | "guardando" | "ok" | "error";

const money = (n: string) =>
  Number(n).toLocaleString("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 });

const btn = "rounded-md border border-line px-3 py-1.5 text-xs font-semibold hover:bg-hover disabled:opacity-40";
const inputCls = "w-full rounded-md border border-line bg-panel px-3 py-2 text-sm outline-none focus:border-accent";

// Buscar un producto existente y vincular el ítem (pestañas Pendientes y Para crear). "Unidades por bulto": un pack
// x12 del comprobante son 12 unidades del producto, así el costo queda por unidad. `children`: otros botones de la fila.
function Vinculador({
  item, productos, onVinculado, children,
}: {
  item: ItemSinVincular; productos: Producto[]; onVinculado: () => void; children?: React.ReactNode;
}) {
  const [productoSel, setProductoSel] = useState<Producto | null>(null);
  const [guardarAlias, setGuardarAlias] = useState(true);
  const [factor, setFactor] = useState("1");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");

  async function vincular() {
    if (!productoSel) return;
    setGuardando(true); setError("");
    // Confirmación previa del costo (solo a futuro). Aceptar = Sí aplica; Cancelar = No: vincula sin tocar costos.
    let aplicarCostos = false;
    const { data: pr } = await supabaseBrowser().from("productos").select("costo_base").eq("id_producto", productoSel.id_producto).maybeSingle();
    const actual = Number(pr?.costo_base) || 0;
    const nuevo = Math.round((Number(item.precio_unitario) / (Number(factor) || 1)) * 100) / 100;
    if (nuevo > 0) {
      const impacto = !(actual > 0) ? "sin costo previo" : nuevo > actual + 0.005 ? "SUBE" : nuevo < actual - 0.005 ? "BAJA" : "sin cambio";
      aplicarCostos = impacto !== "sin cambio" && window.confirm(
        `¿Aplicar el costo de este renglón a "${productoSel.nombre}"?\n\nCosto base actual: ${actual > 0 ? money(String(actual)) : "—"}\nCosto base del renglón (sin descuento ni IVA): ${money(String(nuevo))}\nImpacto: ${impacto}\n\nAlcance: solo a futuro; no modifica comprobantes ni historial anteriores. Esto REEMPLAZA el costo vigente: ¿es a propósito?\n\nAceptar = Sí, aplicar · Cancelar = No, vincular sin tocar costos.`);
    }
    const r = await fetch("/api/mapeo/vincular", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id_item: item.id_item, id_producto: productoSel.id_producto, guardar_alias: guardarAlias, factor_unidad: Number(factor) || 1, aplicar_costos: aplicarCostos }),
    });
    const j = await r.json().catch(() => ({}));
    setGuardando(false);
    if (!r.ok) return setError(j.error ?? "Error");
    onVinculado();
  }

  const porUnidad = Number(item.precio_unitario) / (Number(factor) || 1);
  return (
    <div className="space-y-2">
      <BuscadorProducto productos={productos} onSelect={setProductoSel} />
      {productoSel && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted">
          <label className="flex items-center gap-2">
            Unidades por bulto
            <input className="w-16 rounded-md border border-line bg-panel px-2 py-1 text-xs outline-none focus:border-accent" type="number" min="1" step="any"
              value={factor} onChange={(e) => setFactor(e.target.value)} />
            {Number(factor) > 1 && <span>→ costo {money(String(porUnidad))} c/u</span>}
          </label>
          <label className="flex cursor-pointer items-center gap-2">
            <input type="checkbox" checked={guardarAlias} onChange={(e) => setGuardarAlias(e.target.checked)} className="accent-accent" />
            Recordar para futuros comprobantes de {item.razon_social}
          </label>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <button className={`${btn} bg-accent text-accent-fg border-accent hover:bg-accent/90`} disabled={!productoSel || guardando} onClick={vincular}>
          {guardando ? "Guardando…" : "Vincular"}
        </button>
        {children}
      </div>
      {error && <p className="text-xs text-neutral-500">{error}</p>}
    </div>
  );
}

function FilaItem({
  item,
  productos,
  acciones,
  onDone,
}: {
  item: ItemSinVincular;
  productos: Producto[];
  acciones: string[];
  onDone: (id_item: number, accion: "MANUAL" | "CREAR_NUEVO") => void;
}) {
  const [accionTxt, setAccionTxt] = useState("");
  const [estado, setEstado] = useState<Estado>("pendiente");
  const [error, setError] = useState("");

  function irACrearNuevo() {
    const params = new URLSearchParams({ item: String(item.id_item) });
    if (item.descripcion_original) params.set("nombre", item.descripcion_original);
    if (item.precio_unitario) params.set("costo", item.precio_unitario);
    window.location.href = `/panel/productos/nuevo?${params.toString()}`;
  }

  async function descartar() {
    setEstado("guardando");
    const r = await fetch("/api/mapeo/descartar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id_item: item.id_item }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setError(j.error ?? "Error"); setEstado("error"); return; }
    setEstado("ok");
    onDone(item.id_item, "MANUAL");
  }

  async function guardarAccion() {
    if (!accionTxt.trim()) return;
    setEstado("guardando");
    const r = await fetch("/api/mapeo/accion", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id_item: item.id_item, accion: accionTxt }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setError(j.error ?? "Error"); setEstado("error"); return; }
    setEstado("ok");
    onDone(item.id_item, "MANUAL");
  }

  if (estado === "ok") return null;

  return (
    <div className="rounded-lg border border-line bg-panel p-4 space-y-3">
      {/* Cabecera del ítem */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <p className="font-semibold text-sm">{item.descripcion_original}</p>
            {(item.repeticiones ?? 1) > 1 && (
              <span className="rounded-full bg-accent/10 text-accent px-2 py-0.5 text-xs font-semibold">
                ×{item.repeticiones} comprobantes
              </span>
            )}
          </div>
          <p className="text-xs text-muted mt-0.5">
            {item.razon_social}
            {item.codigo_proveedor ? ` · Cód: ${item.codigo_proveedor}` : ""}
            {" · "}{item.tipo_comprobante} {item.numero_comprobante}
            {" · "}{new Date(item.fecha_comprobante + "T00:00:00").toLocaleDateString("es-AR")}
          </p>
        </div>
        <div className="text-right shrink-0">
          <p className="text-sm font-semibold">{money(item.importe_total)}</p>
          <p className="text-xs text-muted">x{Number(item.cantidad)} · {money(item.precio_unitario)} c/u</p>
        </div>
      </div>

      {/* Buscador, vincular y demás acciones */}
      <Vinculador item={item} productos={productos} onVinculado={() => { setEstado("ok"); onDone(item.id_item, "MANUAL"); }}>
        <button
          className={btn}
          onClick={irACrearNuevo}
        >
          Crear producto nuevo
        </button>
        <button
          className={btn}
          disabled={estado === "guardando"}
          onClick={descartar}
        >
          Descartar
        </button>
      </Vinculador>

      {/* No es un producto: escribir o elegir la acción a realizar */}
      <div className="flex gap-2 flex-wrap items-center">
        <input
          className={`${inputCls} flex-1 min-w-48`}
          list={`acciones-${item.id_item}`}
          placeholder="Otra acción (ej. nota de crédito)…"
          value={accionTxt}
          maxLength={120}
          onChange={(e) => setAccionTxt(e.target.value)}
        />
        <datalist id={`acciones-${item.id_item}`}>
          {acciones.map((a) => <option key={a} value={a} />)}
        </datalist>
        <button className={btn} disabled={!accionTxt.trim() || estado === "guardando"} onClick={guardarAccion}>
          Guardar acción
        </button>
      </div>
      {estado === "error" && <p className="text-xs text-neutral-500">{error}</p>}
    </div>
  );
}

// Ítem marcado para crear: si el producto ya existe se vincula (también los "para crear" iguales del proveedor).
function FilaParaCrear({
  item,
  productos,
  onDescartar,
  onVinculado,
}: {
  item: ItemSinVincular;
  productos: Producto[];
  onDescartar: (id: number) => void;
  onVinculado: (item: ItemSinVincular) => void;
}) {
  const [descartando, setDescartando] = useState(false);

  function irACrear() {
    const params = new URLSearchParams({ item: String(item.id_item) });
    if (item.descripcion_original) params.set("nombre", item.descripcion_original);
    if (item.precio_unitario) params.set("costo", item.precio_unitario);
    window.location.href = `/panel/productos/nuevo?${params.toString()}`;
  }

  async function descartar() {
    setDescartando(true);
    const r = await fetch("/api/mapeo/descartar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id_item: item.id_item }),
    });
    if (r.ok) {
      onDescartar(item.id_item);
    } else {
      setDescartando(false);
    }
  }

  return (
    <div className="rounded-lg border border-neutral-500/30 bg-panel p-4 space-y-2">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="font-semibold text-sm">{item.descripcion_original}</p>
          <p className="text-xs text-muted mt-0.5">
            {item.razon_social}
            {item.codigo_proveedor ? ` · Cód: ${item.codigo_proveedor}` : ""}
            {" · "}{item.tipo_comprobante} {item.numero_comprobante}
            {" · "}{new Date(item.fecha_comprobante + "T00:00:00").toLocaleDateString("es-AR")}
          </p>
        </div>
        <div className="text-right shrink-0">
          <p className="text-sm font-semibold">{money(item.importe_total)}</p>
          <p className="text-xs text-muted">x{Number(item.cantidad)} · {money(item.precio_unitario)} c/u</p>
        </div>
      </div>
      <Vinculador item={item} productos={productos} onVinculado={() => onVinculado(item)}>
        <button
          className={`${btn} bg-neutral-500 text-white border-neutral-500 hover:bg-neutral-600`}
          onClick={irACrear}
        >
          Crear producto
        </button>
        <button
          className={`${btn} hover:bg-neutral-500/10 hover:border-neutral-400 hover:text-neutral-500`}
          onClick={descartar}
          disabled={descartando}
        >
          {descartando ? "Descartando…" : "Descartar"}
        </button>
      </Vinculador>
    </div>
  );
}

type Tab = "pendientes" | "para-crear";

export default function MapeoItems({
  items: itemsInit,
  itemsParaCrear: itemsParaCrearInit,
  productos,
  acciones,
}: {
  items: ItemSinVincular[];
  itemsParaCrear: ItemSinVincular[];
  productos: Producto[];
  acciones: string[];
}) {
  const searchParams = useSearchParams();
  const [items, setItems] = useState(itemsInit);
  const [itemsParaCrear, setItemsParaCrear] = useState(itemsParaCrearInit);
  const [filtroProv, setFiltroProv] = useState(searchParams.get("proveedor") ?? "todos");
  const [tab, setTab] = useState<Tab>("pendientes");

  const proveedores = useMemo(() => {
    const map = new Map<string, string>();
    itemsInit.forEach((i) => map.set(String(i.id_proveedor), i.razon_social));
    return Array.from(map.entries()).sort((a, b) => a[1].localeCompare(b[1]));
  }, [itemsInit]);

  const visibles = useMemo(
    () => (filtroProv === "todos" ? items : items.filter((i) => String(i.id_proveedor) === filtroProv)),
    [items, filtroProv]
  );

  function handleDone(id_item: number) {
    setItems((prev) => prev.filter((i) => i.id_item !== id_item));
  }

  function handleDescartar(id_item: number) {
    setItemsParaCrear((prev) => prev.filter((i) => i.id_item !== id_item));
  }

  // La API vincula también los "para crear" con la misma descripción del mismo proveedor.
  function handleVinculadoParaCrear(item: ItemSinVincular) {
    setItemsParaCrear((prev) => prev.filter((i) => !(i.id_proveedor === item.id_proveedor && i.descripcion_original === item.descripcion_original)));
  }

  const pendientes = items.length;
  const tabCls = (t: Tab) =>
    `px-4 py-2 text-sm font-semibold rounded-md transition-colors ${
      tab === t
        ? t === "para-crear"
          ? "bg-neutral-500/10 text-neutral-600 dark:text-neutral-400"
          : "bg-accent/10 text-accent"
        : "text-muted hover:bg-hover"
    }`;

  return (
    <div className="space-y-4">
      {/* Pestañas */}
      <div className="flex gap-1 rounded-lg border border-line bg-panel p-1 w-fit">
        <button className={tabCls("pendientes")} onClick={() => setTab("pendientes")}>
          Pendientes {pendientes > 0 && <span className="ml-1.5 text-xs opacity-70">({pendientes})</span>}
        </button>
        <button className={tabCls("para-crear")} onClick={() => setTab("para-crear")}>
          Para crear {itemsParaCrear.length > 0 && <span className="ml-1.5 text-xs opacity-70">({itemsParaCrear.length})</span>}
        </button>
      </div>

      {/* Pestaña Pendientes */}
      {tab === "pendientes" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-sm text-muted">{pendientes} {pendientes === 1 ? "ítem pendiente" : "ítems pendientes"}</p>
            <select
              className="rounded-md border border-line bg-panel px-3 py-1.5 text-sm outline-none focus:border-accent"
              value={filtroProv}
              onChange={(e) => setFiltroProv(e.target.value)}
            >
              <option value="todos">Todos los proveedores</option>
              {proveedores.map(([id, nombre]) => (
                <option key={id} value={id}>
                  {nombre} ({itemsInit.filter((i) => String(i.id_proveedor) === id).length})
                </option>
              ))}
            </select>
          </div>
          {visibles.length === 0 ? (
            <div className="rounded-lg border border-line p-8 text-center text-muted text-sm">
              {pendientes === 0 ? "✅ Todos los ítems están vinculados" : "No hay ítems para este filtro"}
            </div>
          ) : (
            <div className="space-y-3">
              {visibles.map((item) => (
                <FilaItem key={item.id_item} item={item} productos={productos} acciones={acciones} onDone={(id) => handleDone(id)} />
              ))}
            </div>
          )}
        </div>
      )}

      {/* Pestaña Para crear */}
      {tab === "para-crear" && (
        <div className="space-y-3">
          {itemsParaCrear.length === 0 ? (
            <div className="rounded-lg border border-line p-8 text-center text-muted text-sm">
              ✅ No hay productos pendientes de crear
            </div>
          ) : (
            itemsParaCrear.map((item) => <FilaParaCrear key={item.id_item} item={item} productos={productos} onDescartar={handleDescartar} onVinculado={handleVinculadoParaCrear} />)
          )}
        </div>
      )}
    </div>
  );
}
