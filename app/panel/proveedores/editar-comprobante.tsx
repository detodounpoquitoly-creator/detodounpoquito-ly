"use client";
// Modal para editar un comprobante: campos del header, ítems con vinculación de producto y actualización de costos.
import { useEffect, useState, useCallback } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { btn, btnPrimary, inputCls, money, Modal, Aviso } from "./ui";
import { TIPOS_COMPROBANTE, labelTipoComprobante } from "@/lib/tipos-comprobante";

interface ItemComp {
  id_item: number;
  id_producto: number | null;
  codigo_proveedor: string | null;
  descripcion_original: string;
  cantidad: number;
  precio_unitario: number;
  descuento_pct: number;
  importe_total: number;
  estado_coincidencia: string;
  factor_unidad: number;
  nombre_producto: string | null;
  costo_actual: number | null;
  costo_x: number;
}

interface ComprobanteFull {
  id_comprobante: number;
  id_proveedor: number;
  tipo_comprobante: string;
  numero_comprobante: string;
  fecha_comprobante: string;
  subtotal: number;
  total_iva: number;
  total_percepciones: number;
  total_comprobante: number;
  estado: string;
  imputa_cta_cte: boolean;
  imputa_stock: boolean;
  nota_revision: string | null;
  items: ItemComp[];
}

interface ProductoBusqueda {
  id_producto: number;
  nombre: string;
  codigo_interno: string | null;
}

const ESTADO_COLOR: Record<string, string> = {
  COINCIDENCIA: "text-neutral-600 dark:text-neutral-400",
  PENDIENTE: "text-neutral-600",
  SIN_COINCIDENCIA: "text-neutral-600",
  NUEVO_PRODUCTO: "text-neutral-600",
};

export default function EditarComprobante({
  idComprobante,
  onCerrar,
  onListo,
}: {
  idComprobante: number;
  onCerrar: () => void;
  onListo?: () => void;
}) {
  const [comp, setComp] = useState<ComprobanteFull | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [guardadoOk, setGuardadoOk] = useState(false);

  // Item con búsqueda abierta
  const [buscarEnItem, setBuscarEnItem] = useState<number | null>(null);
  const [busqTerm, setBusqTerm] = useState("");
  const [busqResultados, setBusqResultados] = useState<ProductoBusqueda[]>([]);
  const [busqLoading, setBusqLoading] = useState(false);
  const [vinculando, setVinculando] = useState<number | null>(null);

  // Item actualizando costo
  const [actualizandoCosto, setActualizandoCosto] = useState<number | null>(null);

  // Catálogo completo; si el comprobante tiene un valor histórico fuera de catálogo, se agrega para no perderlo
  const opcionesTipo = comp && !(TIPOS_COMPROBANTE as readonly string[]).includes(comp.tipo_comprobante)
    ? [comp.tipo_comprobante, ...TIPOS_COMPROBANTE]
    : [...TIPOS_COMPROBANTE];

  const cargar = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/comprobantes/${idComprobante}`);
      if (!res.ok) throw new Error(`Error ${res.status}`);
      setComp(await res.json());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error al cargar");
    } finally {
      setLoading(false);
    }
  }, [idComprobante]);

  useEffect(() => { cargar(); }, [cargar]);

  // Búsqueda de productos
  useEffect(() => {
    if (!busqTerm.trim() || busqTerm.length < 2) { setBusqResultados([]); return; }
    const t = setTimeout(async () => {
      setBusqLoading(true);
      const { data } = await supabaseBrowser()
        .from("productos")
        .select("id_producto,nombre,codigo_interno")
        .or(`nombre.ilike.%${busqTerm}%,codigo_interno.ilike.%${busqTerm}%`)
        .limit(12);
      setBusqResultados((data ?? []) as ProductoBusqueda[]);
      setBusqLoading(false);
    }, 280);
    return () => clearTimeout(t);
  }, [busqTerm]);

  const guardarHeader = async () => {
    if (!comp) return;
    setGuardando(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/comprobantes/${idComprobante}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fecha_comprobante: comp.fecha_comprobante,
          tipo_comprobante: comp.tipo_comprobante,
          numero_comprobante: comp.numero_comprobante,
          subtotal: comp.subtotal,
          total_iva: comp.total_iva,
          total_percepciones: comp.total_percepciones,
          total_comprobante: comp.total_comprobante,
          nota_revision: comp.nota_revision,
        }),
      });
      if (!res.ok) { const e = await res.json(); throw new Error(e.error || `Error ${res.status}`); }
      setGuardadoOk(true);
      setTimeout(() => setGuardadoOk(false), 2500);
      onListo?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error al guardar");
    } finally {
      setGuardando(false);
    }
  };

  // Aprobar único: /aprobar → aprobar_comprobante (cuenta, stock y costo según la regla del proveedor + tipo).
  const aprobar = async () => {
    if (!comp || !window.confirm("¿Aprobar? Aplica cuenta, stock y costo según la regla del proveedor para este tipo.")) return;
    setGuardando(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/comprobantes/${idComprobante}/aprobar`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ aprobar: true }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || `Error ${res.status}`);
      setComp({ ...comp, estado: "APROBADO" });
      onListo?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error al aprobar");
    } finally {
      setGuardando(false);
    }
  };

  const vincularProducto = async (idItem: number, idProducto: number) => {
    setVinculando(idItem);
    try {
      const res = await fetch(`/api/admin/comprobantes/${idComprobante}/editar`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items: [{ id_item: idItem, id_producto: idProducto }] }),
      });
      if (!res.ok) { const e = await res.json(); throw new Error(e.error || `Error ${res.status}`); }
      setBuscarEnItem(null);
      setBusqTerm("");
      setBusqResultados([]);
      cargar();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error al vincular");
    } finally {
      setVinculando(null);
    }
  };

  const desvincularProducto = async (idItem: number) => {
    setVinculando(idItem);
    try {
      const res = await fetch(`/api/admin/comprobantes/${idComprobante}/editar`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items: [{ id_item: idItem, id_producto: null }] }),
      });
      if (!res.ok) { const e = await res.json(); throw new Error(e.error || "Error"); }
      cargar();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error al desvincular");
    } finally {
      setVinculando(null);
    }
  };

  const actualizarCosto = async (idItem: number, nuevoPrecio: number) => {
    setActualizandoCosto(idItem);
    try {
      const res = await fetch(`/api/admin/comprobantes/${idComprobante}/costos`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id_item: idItem, nuevo_precio: nuevoPrecio }),
      });
      if (!res.ok) { const e = await res.json(); throw new Error(e.error || "Error"); }
      cargar();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error al actualizar costo");
    } finally {
      setActualizandoCosto(null);
    }
  };

  const set = (k: keyof ComprobanteFull, v: unknown) => setComp((c) => c ? { ...c, [k]: v } : c);

  return (
    <Modal titulo={`Editar comprobante ${comp ? `· ${comp.tipo_comprobante.replace(/_/g, " ")} ${comp.numero_comprobante}` : ""}`} onCerrar={onCerrar}>
      {loading && <p className="text-sm text-muted py-4 text-center">Cargando…</p>}
      {error && <Aviso>{error}</Aviso>}
      {!loading && comp && (
        <div className="space-y-5">
          {/* Header del comprobante */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-semibold text-muted mb-1 uppercase tracking-wide">Fecha</label>
              <input type="date" value={comp.fecha_comprobante} onChange={(e) => set("fecha_comprobante", e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className="block text-xs font-semibold text-muted mb-1 uppercase tracking-wide">Tipo</label>
              <select value={comp.tipo_comprobante} onChange={(e) => set("tipo_comprobante", e.target.value)} className={inputCls}>
                {opcionesTipo.map((t) => <option key={t} value={t}>{labelTipoComprobante(t)}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-muted mb-1 uppercase tracking-wide">Número</label>
              <input type="text" value={comp.numero_comprobante} onChange={(e) => set("numero_comprobante", e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className="block text-xs font-semibold text-muted mb-1 uppercase tracking-wide">Subtotal</label>
              <input type="number" value={comp.subtotal} onChange={(e) => set("subtotal", Number(e.target.value))} className={inputCls} />
            </div>
            <div>
              <label className="block text-xs font-semibold text-muted mb-1 uppercase tracking-wide">IVA</label>
              <input type="number" value={comp.total_iva} onChange={(e) => set("total_iva", Number(e.target.value))} className={inputCls} />
            </div>
            <div>
              <label className="block text-xs font-semibold text-muted mb-1 uppercase tracking-wide">Total</label>
              <input type="number" value={comp.total_comprobante} onChange={(e) => set("total_comprobante", Number(e.target.value))} className={inputCls + " font-bold"} />
            </div>
            <div>
              <label className="block text-xs font-semibold text-muted mb-1 uppercase tracking-wide">Estado</label>
              <div className="flex items-center gap-2">
                <span className="text-sm">{comp.estado}</span>
                {comp.estado !== "APROBADO" && comp.estado !== "ANULADO" && (
                  <button type="button" onClick={aprobar} disabled={guardando} className={btnPrimary}>Aprobar</button>
                )}
              </div>
            </div>
            <div className="col-span-2 flex flex-col gap-1.5 justify-end">
              <label className="flex items-center gap-2.5 cursor-pointer rounded-md border border-line bg-hover px-3 py-2">
                <input type="checkbox" checked={comp.imputa_cta_cte} disabled title="Lo fija la regla del proveedor para este tipo" className="accent-accent size-4" />
                <span className="text-sm">Contabilizar para saldo de cuenta corriente</span>
              </label>
              <label className="flex items-center gap-2.5 cursor-pointer rounded-md border border-line bg-hover px-3 py-2">
                <input type="checkbox" checked={comp.imputa_stock} disabled title="Lo fija la regla del proveedor para este tipo" className="accent-accent size-4" />
                <span className="text-sm">Imputar al stock</span>
              </label>
            </div>
          </div>

          <div className="flex gap-2 items-center">
            <button onClick={guardarHeader} disabled={guardando} className={btnPrimary}>
              {guardando ? "Guardando…" : "Guardar comprobante"}
            </button>
            {guardadoOk && <span className="text-sm text-neutral-600 dark:text-neutral-400">✓ Guardado</span>}
          </div>

          {/* Ítems */}
          {comp.items.length > 0 && (
            <div>
              <h3 className="text-sm font-semibold text-muted uppercase tracking-wide mb-2">
                Ítems ({comp.items.length})
              </h3>
              <div className="space-y-2">
                {comp.items.map((item) => {
                  const costoDiferente = item.costo_actual !== null && item.costo_x > 0 && Math.abs(item.costo_actual - item.costo_x) > 0.01;
                  const busqAbierta = buscarEnItem === item.id_item;

                  return (
                    <div key={item.id_item} className="rounded-md border border-line bg-hover p-3 space-y-2">
                      {/* Fila principal del ítem */}
                      <div className="flex items-start gap-2 flex-wrap">
                        <div className="flex-1 min-w-0">
                          <div className="font-medium text-sm truncate" title={item.descripcion_original}>
                            {item.descripcion_original}
                          </div>
                          <div className="text-xs text-muted mt-0.5">
                            {item.cantidad} u. × {money(item.precio_unitario)}
                            {item.descuento_pct > 0 && ` − ${item.descuento_pct}%`}
                            {" = "}
                            <span className="font-medium">{money(item.importe_total)}</span>
                            {item.codigo_proveedor && <span className="ml-2 opacity-60">Cód: {item.codigo_proveedor}</span>}
                          </div>
                        </div>
                        <span className={`text-xs font-medium shrink-0 ${ESTADO_COLOR[item.estado_coincidencia] ?? "text-muted"}`}>
                          {item.estado_coincidencia.replace(/_/g, " ")}
                        </span>
                      </div>

                      {/* Producto vinculado */}
                      {item.id_producto && item.nombre_producto && (
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs rounded-full bg-neutral-500/10 text-neutral-700 dark:text-neutral-400 px-2 py-0.5 font-medium">
                            {item.nombre_producto}
                          </span>
                          {/* Comparación de costos */}
                          {costoDiferente && (
                            <span className="text-xs rounded-full bg-neutral-500/10 text-neutral-700 px-2 py-0.5 font-medium">
                              Costo anterior: {money(item.costo_actual!)} → nuevo: {money(item.costo_x)}
                            </span>
                          )}
                          {item.costo_actual !== null && !costoDiferente && (
                            <span className="text-xs text-muted">Costo vigente: {money(item.costo_actual)}</span>
                          )}
                          {costoDiferente && (
                            <button
                              onClick={() => actualizarCosto(item.id_item, item.costo_x)}
                              disabled={actualizandoCosto === item.id_item}
                              className={btn + " text-xs"}
                            >
                              {actualizandoCosto === item.id_item ? "Actualizando…" : "↑ Actualizar costo"}
                            </button>
                          )}
                          <button
                            onClick={() => desvincularProducto(item.id_item)}
                            disabled={vinculando === item.id_item}
                            className={btn + " text-xs text-muted"}
                          >
                            Desvincular
                          </button>
                        </div>
                      )}

                      {/* Sin producto: buscar o crear */}
                      {!item.id_producto && (
                        <div>
                          {!busqAbierta ? (
                            <div className="flex gap-2">
                              <button onClick={() => { setBuscarEnItem(item.id_item); setBusqTerm(""); setBusqResultados([]); }} className={btn + " text-xs"}>
                                🔗 Vincular producto
                              </button>
                              <a href="/panel/stock/nuevo" target="_blank" rel="noreferrer" className={btn + " text-xs"}>
                                + Crear producto nuevo
                              </a>
                            </div>
                          ) : (
                            <div className="space-y-1.5">
                              <div className="flex gap-2">
                                <input
                                  type="text"
                                  value={busqTerm}
                                  onChange={(e) => setBusqTerm(e.target.value)}
                                  placeholder="Buscar por nombre o código…"
                                  autoFocus
                                  className={inputCls + " flex-1"}
                                />
                                <button onClick={() => { setBuscarEnItem(null); setBusqTerm(""); }} className={btn + " text-xs"}>
                                  Cancelar
                                </button>
                              </div>
                              {busqLoading && <p className="text-xs text-muted">Buscando…</p>}
                              {busqResultados.length > 0 && (
                                <div className="rounded border border-line divide-y divide-line max-h-48 overflow-y-auto">
                                  {busqResultados.map((prod) => (
                                    <button
                                      key={prod.id_producto}
                                      onClick={() => vincularProducto(item.id_item, prod.id_producto)}
                                      disabled={vinculando === item.id_item}
                                      className="w-full text-left px-3 py-2 text-sm hover:bg-hover flex justify-between"
                                    >
                                      <span>{prod.nombre}</span>
                                      {prod.codigo_interno && <span className="text-xs text-muted ml-2">{prod.codigo_interno}</span>}
                                    </button>
                                  ))}
                                </div>
                              )}
                              {!busqLoading && busqTerm.length >= 2 && busqResultados.length === 0 && (
                                <div className="flex items-center gap-2">
                                  <p className="text-xs text-muted">Sin resultados para &quot;{busqTerm}&quot;.</p>
                                  <a href="/panel/stock/nuevo" target="_blank" rel="noreferrer" className={btn + " text-xs"}>
                                    + Crear producto nuevo
                                  </a>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
          {comp.items.length === 0 && (
            <p className="text-sm text-muted">Este comprobante no tiene ítems cargados.</p>
          )}
        </div>
      )}
    </Modal>
  );
}
