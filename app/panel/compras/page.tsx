"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import EditarComprobante from "@/app/panel/proveedores/editar-comprobante";
import BorrarComprobante from "@/app/panel/proveedores/borrar-comprobante";
import { TIPOS_COMPROBANTE, labelTipoComprobante, movimientoDeTipo } from "@/lib/tipos-comprobante";

// ─── Tipos ────────────────────────────────────────────────────────────────────
type TipoComp = { id: number; nombre: string; movimiento: "debe" | "haber" | "neutral"; es_custom: boolean };
type Prov = { id_proveedor: number; razon_social: string; cuit: string | null };
type Prod = { id_producto: number; nombre: string; codigo_interno: string; stock_actual: number; es_fraccion: boolean };
type ProdAlias = { id_producto: number; nombre: string; codigo_interno: string; stock_actual: number };
type Linea = { uid: number; id_producto: string; nombre_producto: string; cantidad: string; precio: string; desc: string; costo_actual: number | null; actualizar_costo: boolean };
type Comp = { id_comprobante: number; id_proveedor: number; tipo_comprobante: string; numero_comprobante: string; fecha_comprobante: string; total_comprobante: number; estado: string; imputa_cta_cte: boolean; imputa_stock: boolean; accion_cta_cte: string | null; accion_stock: string | null; proveedores: { id_proveedor: number; razon_social: string } | null };
type CostoAviso = { nombre: string; precio_anterior: number | null; precio_nuevo: number };

const sb = supabaseBrowser();
const I = "w-full rounded-md border border-line bg-panel px-3 py-2 text-sm outline-none focus:border-accent";
const BTN = "rounded-md border border-line px-3 py-2 text-sm font-medium hover:bg-hover";
const money = (n: number) => n.toLocaleString("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 2 });
let uid = 0;
const vacia = (): Linea => ({ uid: ++uid, id_producto: "", nombre_producto: "", cantidad: "1", precio: "", desc: "0", costo_actual: null, actualizar_costo: false });

export default function ComprobantesPage() {
  // ── Tipos ──
  const [tipos, setTipos] = useState<TipoComp[]>([]);
  const [creandoTipo, setCreandoTipo] = useState(false);
  const [nuevoTipo, setNuevoTipo] = useState({ nombre: "", movimiento: "debe" as "debe" | "haber" | "neutral" });
  const [tipoMsg, setTipoMsg] = useState("");
  const [guardandoTipo, setGuardandoTipo] = useState(false);

  // ── Proveedor ──
  const [provs, setProvs] = useState<Prov[]>([]);
  const [idProv, setIdProv] = useState("");
  const [creandoProv, setCreandoProv] = useState(false);
  const [nuevoProv, setNuevoProv] = useState({ razon_social: "", cuit: "" });
  const [guardandoProv, setGuardandoProv] = useState(false);

  // ── Cabecera comprobante ──
  const [tipo, setTipo] = useState("FACTURA_A");
  const [numero, setNumero] = useState("");
  const [fecha, setFecha] = useState(new Date().toISOString().slice(0, 10));

  // ── Checkboxes ──
  const [imputaCta, setImputaCta] = useState(true);
  const [imputaStock, setImputaStock] = useState(true);
  const [imputaCostos, setImputaCostos] = useState(false);

  // ── Ítems (cuando imputaStock) ──
  const [lineas, setLineas] = useState<Linea[]>([vacia()]);
  const [soloEsteProv, setSoloEsteProv] = useState(true);
  const [prodsAll, setProdsAll] = useState<Prod[]>([]);
  const [prodsAlias, setProdsAlias] = useState<ProdAlias[]>([]);
  const [buscandoProd, setBuscandoProd] = useState<number | null>(null); // uid de la linea buscando
  const [qProd, setQProd] = useState("");

  // ── Totales ──
  const [totalIva, setTotalIva] = useState("0");
  const [totalPerc, setTotalPerc] = useState("0");
  const [totalManual, setTotalManual] = useState(""); // cuando !imputaStock

  // ── Lista y filtros ──
  const [comps, setComps] = useState<Comp[]>([]);
  const [filtProv, setFiltProv] = useState("");
  const [filtTipo, setFiltTipo] = useState("");
  const [refresco, setRefresco] = useState(0); // remonta filas si se cancela un cambio

  // ── Estado UI ──
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [avisosCostos, setAvisosCostos] = useState<CostoAviso[]>([]);
  const [editandoComp, setEditandoComp] = useState<number | null>(null);

  // ─── Carga inicial ───────────────────────────────────────────────────────────
  const cargar = useCallback(async () => {
    const [tRes, pRes, cRes, rRes] = await Promise.all([
      fetch("/api/admin/tipos-comprobante").then((r) => r.json()),
      sb.from("proveedores").select("id_proveedor,razon_social,cuit").ilike("estado", "activo").order("razon_social"),
      sb.from("comprobantes_compra")
        .select("id_comprobante,id_proveedor,tipo_comprobante,numero_comprobante,fecha_comprobante,total_comprobante,estado,imputa_cta_cte,imputa_stock,proveedores(id_proveedor,razon_social)")
        .order("fecha_comprobante", { ascending: false })
        .order("id_comprobante", { ascending: false })
        .limit(2000),
      sb.from("regla_impacto_proveedor").select("id_proveedor,tipo_comprobante,accion_cta_cte,accion_stock"),
    ]);
    if (Array.isArray(tRes)) setTipos(tRes as TipoComp[]);
    if (!pRes.error) setProvs((pRes.data ?? []) as Prov[]);
    // Acciones por proveedor + tipo: sin regla -> null (la grilla lo muestra como "Sin regla (a Revisión)").
    if (!cRes.error) {
      const reglas = new Map((rRes.data ?? []).map((r) => [`${r.id_proveedor}|${r.tipo_comprobante}`, r]));
      setComps(((cRes.data ?? []) as unknown as Comp[]).map((c) => {
        const r = reglas.get(`${c.id_proveedor}|${c.tipo_comprobante}`);
        return { ...c, accion_cta_cte: r?.accion_cta_cte ?? null, accion_stock: r?.accion_stock ?? null };
      }));
    }
  }, []);

  useEffect(() => { cargar(); }, [cargar]);

  // Cuando cambia el proveedor: recargar alias + todos los productos
  useEffect(() => {
    if (!idProv) { setProdsAlias([]); return; }
    sb.from("alias_producto_proveedor")
      .select("id_producto, productos(id_producto,nombre,codigo_interno,stock_actual)")
      .eq("id_proveedor", parseInt(idProv))
      .then(({ data }) => {
        const prods = (data ?? [])
          .map((a: { id_producto: number; productos: unknown }) => {
            const p = a.productos as { id_producto: number; nombre: string; codigo_interno: string; stock_actual: number } | null;
            return p ? { id_producto: p.id_producto, nombre: p.nombre, codigo_interno: p.codigo_interno, stock_actual: p.stock_actual } : null;
          })
          .filter(Boolean) as ProdAlias[];
        setProdsAlias(prods);
      });
    if (prodsAll.length === 0) {
      sb.from("productos").select("id_producto,nombre,codigo_interno,stock_actual,es_fraccion").eq("estado", "ACTIVO").order("nombre").limit(2000)
        .then(({ data }) => setProdsAll((data ?? []) as Prod[]));
    }
  }, [idProv, prodsAll.length]);

  // ─── CUIT automático ─────────────────────────────────────────────────────────
  const cuitProveedor = useMemo(() => {
    const p = provs.find((p) => String(p.id_proveedor) === idProv);
    return p?.cuit ?? "";
  }, [provs, idProv]);

  // ─── Tipo seleccionado ────────────────────────────────────────────────────────
  const tipoInfo = useMemo(() => tipos.find((t) => t.nombre === tipo), [tipos, tipo]);
  const movimiento = tipoInfo?.movimiento ?? movimientoDeTipo(tipo);

  // ─── Productos filtrados para búsqueda ───────────────────────────────────────
  const prodsParaBuscar: Prod[] = useMemo(() => {
    if (!imputaStock) return [];
    const base = soloEsteProv && prodsAlias.length > 0
      ? prodsAlias.map((a) => ({ ...a, es_fraccion: false }))
      : prodsAll;
    if (!qProd.trim()) return base.slice(0, 8);
    const q = qProd.toLowerCase();
    return base.filter((p) => p.nombre.toLowerCase().includes(q) || p.codigo_interno.toLowerCase().includes(q)).slice(0, 8);
  }, [imputaStock, soloEsteProv, prodsAlias, prodsAll, qProd]);

  // ─── Totales ─────────────────────────────────────────────────────────────────
  const subtotalItems = useMemo(() =>
    lineas.reduce((s, l) => s + (Number(l.cantidad) || 0) * (Number(l.precio) || 0) * (1 - (Number(l.desc) || 0) / 100), 0),
    [lineas]
  );
  const totalComprobante = imputaStock
    ? Math.round((subtotalItems + (Number(totalIva) || 0) + (Number(totalPerc) || 0)) * 100) / 100
    : Number(totalManual) || 0;

  // ─── Helpers ítems ───────────────────────────────────────────────────────────
  const setL = (uid: number, k: keyof Linea, v: string | boolean | number | null) =>
    setLineas((ls) => ls.map((l) => (l.uid === uid ? { ...l, [k]: v } : l)));

  async function seleccionarProducto(lineaUid: number, prod: Prod) {
    setBuscandoProd(null);
    setQProd("");
    // Buscar costo actual
    const { data: precio } = await sb.from("precios").select("costo_unitario").eq("id_producto", prod.id_producto).single();
    setLineas((ls) => ls.map((l) => l.uid === lineaUid
      ? { ...l, id_producto: String(prod.id_producto), nombre_producto: prod.nombre, precio: precio?.costo_unitario ? String(precio.costo_unitario) : "", costo_actual: precio?.costo_unitario ?? null }
      : l
    ));
  }

  // ─── Crear tipo custom ───────────────────────────────────────────────────────
  async function crearTipo() {
    if (!nuevoTipo.nombre.trim()) return setTipoMsg("Ingresá el nombre.");
    setGuardandoTipo(true);
    const r = await fetch("/api/admin/tipos-comprobante", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(nuevoTipo),
    });
    const j = await r.json();
    setGuardandoTipo(false);
    if (!r.ok) return setTipoMsg(j.error ?? "Error");
    setTipos((ts) => [...ts, j as TipoComp]);
    setTipo(j.nombre);
    setCreandoTipo(false);
    setNuevoTipo({ nombre: "", movimiento: "debe" });
    setTipoMsg("");
  }

  // ─── Crear proveedor ─────────────────────────────────────────────────────────
  async function crearProveedor() {
    const cuit = nuevoProv.cuit.replace(/\D/g, "");
    if (!nuevoProv.razon_social.trim() || cuit.length !== 11) return setMsg("Razón social y CUIT de 11 dígitos.");
    setGuardandoProv(true);
    const { data, error } = await sb.from("proveedores")
      .insert({ razon_social: nuevoProv.razon_social.trim(), cuit, estado: "activo" })
      .select("id_proveedor")
      .single();
    setGuardandoProv(false);
    if (error) return setMsg(error.message);
    setCreandoProv(false);
    setNuevoProv({ razon_social: "", cuit: "" });
    await cargar();
    setIdProv(String(data.id_proveedor));
    setMsg("Proveedor creado.");
  }

  // ─── Guardar comprobante ─────────────────────────────────────────────────────
  async function guardar() {
    setAvisosCostos([]);
    if (!idProv) return setMsg("Seleccioná un proveedor.");
    if (!numero.trim()) return setMsg("Ingresá el número de comprobante.");
    if (imputaStock) {
      const itemsValidos = lineas.filter((l) => l.id_producto);
      if (!itemsValidos.length) return setMsg("Agregá al menos un producto cuando imputa stock.");
      if (itemsValidos.some((l) => !(Number(l.cantidad) > 0))) return setMsg("Revisá las cantidades.");
    }
    if (!imputaStock && !totalManual) return setMsg("Ingresá el total del comprobante.");

    setBusy(true);
    setMsg("Guardando…");

    const itemsValidos = lineas.filter((l) => l.id_producto && Number(l.cantidad) > 0);
    const body = {
      id_proveedor: parseInt(idProv),
      tipo_comprobante: tipo,
      movimiento_tipo: movimiento,
      numero_comprobante: numero.trim(),
      fecha_comprobante: fecha,
      subtotal: subtotalItems,
      total_iva: Number(totalIva) || 0,
      total_percepciones: Number(totalPerc) || 0,
      total_comprobante: totalComprobante,
      imputa_cta_cte: imputaCta,
      imputa_stock: imputaStock,
      items: imputaStock
        ? itemsValidos.map((l) => ({
            id_producto: parseInt(l.id_producto),
            descripcion: l.nombre_producto,
            cantidad: Number(l.cantidad),
            precio_unitario: Number(l.precio),
            descuento_pct: Number(l.desc) || 0,
            actualizar_costo: imputaCostos && l.actualizar_costo,
          }))
        : undefined,
    };

    const r = await fetch("/api/admin/comprobantes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const j = await r.json();
    setBusy(false);

    if (!r.ok) return setMsg(j.error ?? "Error al guardar");

    // Avisos de costos actualizados
    if (j.costos_actualizados?.length > 0) {
      const nombres = itemsValidos.reduce<Record<number, string>>((acc, l) => {
        acc[parseInt(l.id_producto)] = l.nombre_producto;
        return acc;
      }, {});
      setAvisosCostos(j.costos_actualizados.map((c: { id_producto: number; precio_anterior: number | null; precio_nuevo: number }) => ({
        nombre: nombres[c.id_producto] ?? `Producto ${c.id_producto}`,
        precio_anterior: c.precio_anterior,
        precio_nuevo: c.precio_nuevo,
      })));
    }

    // Reset form
    setNumero("");
    setTotalIva("0");
    setTotalPerc("0");
    setTotalManual("");
    setLineas([vacia()]);
    setMsg("✓ Comprobante registrado correctamente.");
    cargar();
  }

  // ─── Filtros lista ────────────────────────────────────────────────────────────
  const compsVisibles = useMemo(() => comps.filter((c) => {
    if (filtProv && String(c.proveedores?.id_proveedor) !== filtProv) return false;
    if (filtTipo && c.tipo_comprobante !== filtTipo) return false;
    return true;
  }), [comps, filtProv, filtTipo]);

  // Sentido de Stock/Cuenta: lo fija la regla del proveedor + tipo (accion_*). Sin regla -> null (va a Revisión).
  const sentidoAccion = (accion: string | null | undefined): "Suma" | "Resta" | null =>
    accion === "suma" ? "Suma" : accion === "resta" ? "Resta" : null;

  // Cambio desde la grilla: pide confirmación antes de guardar.
  async function cambiarComp(c: Comp, cambios: Partial<Record<"estado" | "imputa_stock" | "imputa_cta_cte", string | boolean>>, etiqueta: string) {
    if (!window.confirm(`¿Confirmar: ${labelTipoComprobante(c.tipo_comprobante)} ${c.numero_comprobante} → ${etiqueta}?`)) {
      setRefresco((n) => n + 1);
      return;
    }
    const r = await fetch(`/api/admin/comprobantes/${c.id_comprobante}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(cambios),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      setMsg(j.error ?? "Error al guardar el cambio");
      setRefresco((n) => n + 1);
      return;
    }
    setMsg("✓ Cambio guardado.");
    cargar();
  }

  const totalFiltrado = useMemo(() => compsVisibles.reduce((s, c) => s + Number(c.total_comprobante), 0), [compsVisibles]);
  // Filtro: todo el catálogo + cualquier valor que ya esté cargado (incluye históricos fuera de catálogo)
  const tiposEnLista = useMemo(() => [...new Set([...TIPOS_COMPROBANTE, ...comps.map((c) => c.tipo_comprobante)])].sort(), [comps]);

  // ─── Render ──────────────────────────────────────────────────────────────────
  return (
    <div className="space-y-5">
      <h1 className="text-xl font-semibold">Comprobantes</h1>

      {/* ── Formulario nuevo ── */}
      <div className="space-y-4 rounded-lg border border-line bg-panel p-4">
        <p className="text-sm font-semibold text-muted">Nuevo comprobante</p>

        {/* Tipo + Proveedor */}
        <div className="grid gap-3 sm:grid-cols-3">
          {/* Tipo */}
          <label className="text-sm">
            Tipo
            <div className="flex gap-2">
              <select className={I} value={tipo} onChange={(e) => { if (e.target.value === "__nuevo__") { setCreandoTipo(true); } else { setTipo(e.target.value); setCreandoTipo(false); } }}>
                {tipos.length === 0 && TIPOS_COMPROBANTE.map((t) => (
                  <option key={t} value={t}>{labelTipoComprobante(t)}</option>
                ))}
                {tipos.map((t) => (
                  <option key={t.nombre} value={t.nombre}>{labelTipoComprobante(t.nombre)}</option>
                ))}
                <option value="__nuevo__">+ Crear tipo…</option>
              </select>
              {tipoInfo && (
                <span className={`self-center rounded px-2 py-1 text-xs font-semibold ${tipoInfo.movimiento === "debe" ? "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400" : tipoInfo.movimiento === "haber" ? "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400" : "bg-muted/30 text-muted"}`}>
                  {tipoInfo.movimiento === "debe" ? "Debe" : tipoInfo.movimiento === "haber" ? "Haber" : "Neutral"}
                </span>
              )}
            </div>
          </label>

          {/* Proveedor */}
          <label className="text-sm sm:col-span-2">
            Emisor / Receptor
            <div className="flex gap-2">
              <select className={I} value={idProv} onChange={(e) => setIdProv(e.target.value)}>
                <option value="">Elegir proveedor…</option>
                {provs.map((p) => <option key={p.id_proveedor} value={p.id_proveedor}>{p.razon_social}</option>)}
              </select>
              <button type="button" className={BTN} onClick={() => setCreandoProv((v) => !v)}>+ Nuevo</button>
            </div>
            {cuitProveedor && <p className="mt-1 text-xs text-muted">CUIT: {cuitProveedor}</p>}
          </label>
        </div>

        {/* Crear tipo inline */}
        {creandoTipo && (
          <div className="grid gap-2 rounded-md border border-line bg-hover p-3 sm:grid-cols-4">
            <label className="text-xs font-semibold sm:col-span-4">Nuevo tipo de comprobante</label>
            <input className={I + " sm:col-span-2"} placeholder="Nombre (ej. ORDEN_COMPRA)" value={nuevoTipo.nombre}
              onChange={(e) => setNuevoTipo((v) => ({ ...v, nombre: e.target.value }))} />
            <select className={I} value={nuevoTipo.movimiento} onChange={(e) => setNuevoTipo((v) => ({ ...v, movimiento: e.target.value as "debe" | "haber" | "neutral" }))}>
              <option value="debe">Debe (suma deuda)</option>
              <option value="haber">Haber (reduce deuda)</option>
              <option value="neutral">Neutral (no afecta)</option>
            </select>
            <div className="flex gap-2">
              <button className={BTN + " flex-1"} disabled={guardandoTipo} onClick={crearTipo}>{guardandoTipo ? "…" : "Crear"}</button>
              <button className={BTN} onClick={() => { setCreandoTipo(false); setTipoMsg(""); }}>✕</button>
            </div>
            {tipoMsg && <p className="text-xs text-red-500 sm:col-span-4">{tipoMsg}</p>}
          </div>
        )}

        {/* Crear proveedor inline */}
        {creandoProv && (
          <div className="grid gap-2 rounded-md border border-line bg-hover p-3 sm:grid-cols-4">
            <label className="text-xs font-semibold sm:col-span-4">Nuevo proveedor</label>
            <input className={I + " sm:col-span-2"} placeholder="Razón social" value={nuevoProv.razon_social}
              onChange={(e) => setNuevoProv((v) => ({ ...v, razon_social: e.target.value }))} />
            <input className={I} placeholder="CUIT (11 dígitos)" value={nuevoProv.cuit}
              onChange={(e) => setNuevoProv((v) => ({ ...v, cuit: e.target.value }))} />
            <div className="flex gap-2">
              <button className={BTN + " flex-1"} disabled={guardandoProv} onClick={crearProveedor}>{guardandoProv ? "…" : "Guardar"}</button>
              <button className={BTN} onClick={() => setCreandoProv(false)}>✕</button>
            </div>
          </div>
        )}

        {/* Número, Fecha */}
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="text-sm">
            N° comprobante
            <input className={I} value={numero} onChange={(e) => setNumero(e.target.value)} placeholder="0001-00001234" />
          </label>
          <label className="text-sm">
            Fecha
            <input type="date" className={I} value={fecha} onChange={(e) => setFecha(e.target.value)} />
          </label>
        </div>

        {/* Checkboxes */}
        <div className="flex flex-wrap gap-4 rounded-md border border-line p-3">
          <label className="flex cursor-pointer items-center gap-2 text-sm select-none">
            <input type="checkbox" className="size-4 accent-accent" checked={imputaCta} onChange={(e) => setImputaCta(e.target.checked)} />
            <span>Saldo / Cuenta corriente</span>
            <span className="text-xs text-muted">({movimiento === "debe" ? "suma deuda" : movimiento === "haber" ? "reduce deuda" : "sin efecto"})</span>
          </label>
          <label className="flex cursor-pointer items-center gap-2 text-sm select-none">
            <input type="checkbox" className="size-4 accent-accent" checked={imputaStock} onChange={(e) => setImputaStock(e.target.checked)} />
            <span>Stock / Ingreso</span>
          </label>
          <label className="flex cursor-pointer items-center gap-2 text-sm select-none">
            <input type="checkbox" className="size-4 accent-accent" checked={imputaCostos} onChange={(e) => setImputaCostos(e.target.checked)} />
            <span>Actualizar costos</span>
          </label>
        </div>

        {/* Sección productos (cuando imputa_stock) */}
        {imputaStock && (
          <div className="space-y-3 rounded-md border border-line p-3">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium">Ítems</p>
              <label className="flex cursor-pointer items-center gap-2 text-xs text-muted select-none">
                <input type="checkbox" className="accent-accent" checked={soloEsteProv} onChange={(e) => setSoloEsteProv(e.target.checked)} />
                Solo productos de este proveedor ({prodsAlias.length})
              </label>
            </div>

            {lineas.map((l) => (
              <div key={l.uid} className="space-y-1">
                <div className="grid items-start gap-2 sm:grid-cols-12">
                  {/* Producto */}
                  <div className="relative sm:col-span-5">
                    {l.id_producto ? (
                      <div className="flex items-center gap-2 rounded-md border border-line bg-panel px-3 py-2 text-sm">
                        <span className="flex-1 truncate">{l.nombre_producto}</span>
                        <button type="button" className="text-muted hover:text-fg" onClick={() => setL(l.uid, "id_producto", "")}><span>✕</span></button>
                      </div>
                    ) : (
                      <div className="relative">
                        <input
                          className={I}
                          placeholder="Buscar producto…"
                          value={buscandoProd === l.uid ? qProd : ""}
                          onFocus={() => { setBuscandoProd(l.uid); setQProd(""); }}
                          onChange={(e) => setQProd(e.target.value)}
                        />
                        {buscandoProd === l.uid && prodsParaBuscar.length > 0 && (
                          <ul className="absolute z-20 mt-1 w-full overflow-hidden rounded-lg border border-line bg-panel shadow-lg">
                            {prodsParaBuscar.map((p) => (
                              <li key={p.id_producto}>
                                <button type="button" className="flex w-full justify-between px-3 py-2 text-left text-xs hover:bg-hover"
                                  onMouseDown={(e) => { e.preventDefault(); seleccionarProducto(l.uid, p); }}>
                                  <span>{p.nombre}</span>
                                  <span className="text-muted">stock {Number(p.stock_actual)}</span>
                                </button>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    )}
                  </div>
                  {/* Cantidad */}
                  <input type="number" step="any" className={I + " sm:col-span-2"} placeholder="Cantidad" value={l.cantidad}
                    onChange={(e) => setL(l.uid, "cantidad", e.target.value)} />
                  {/* Precio */}
                  <input type="number" step="any" className={I + " sm:col-span-2"} placeholder="Precio unit." value={l.precio}
                    onChange={(e) => setL(l.uid, "precio", e.target.value)} />
                  {/* Desc % */}
                  <input type="number" step="any" className={I + " sm:col-span-1"} placeholder="Desc %" value={l.desc}
                    onChange={(e) => setL(l.uid, "desc", e.target.value)} />
                  {/* Subtotal */}
                  <span className="self-center text-right text-sm sm:col-span-1">
                    {money((Number(l.cantidad) || 0) * (Number(l.precio) || 0) * (1 - (Number(l.desc) || 0) / 100))}
                  </span>
                  {/* Eliminar */}
                  <button type="button" className={BTN + " sm:col-span-1"} onClick={() => setLineas((ls) => ls.length > 1 ? ls.filter((x) => x.uid !== l.uid) : ls)}>✕</button>
                </div>

                {/* Costo: comparación (si imputaCostos y hay precio cargado) */}
                {imputaCostos && l.id_producto && l.precio && (
                  <div className="ml-0 flex items-center gap-3 pl-1">
                    {l.costo_actual !== null ? (
                      <>
                        <span className="text-xs text-muted">
                          Costo actual: {money(l.costo_actual)} → Comprobante: {money(Number(l.precio))}
                          {Math.abs(Number(l.precio) - l.costo_actual) > 0.01 && (
                            <span className={Number(l.precio) > l.costo_actual ? " text-orange-500" : " text-green-600"}>
                              {" "}({Number(l.precio) > l.costo_actual ? "+" : ""}{((Number(l.precio) / l.costo_actual - 1) * 100).toFixed(1)}%)
                            </span>
                          )}
                        </span>
                        {Math.abs(Number(l.precio) - l.costo_actual) > 0.01 && (
                          <label className="flex cursor-pointer items-center gap-1 text-xs select-none">
                            <input type="checkbox" className="accent-accent" checked={l.actualizar_costo}
                              onChange={(e) => setL(l.uid, "actualizar_costo", e.target.checked)} />
                            Actualizar costo
                          </label>
                        )}
                      </>
                    ) : (
                      <span className="text-xs text-muted">Sin costo registrado → se guardará {money(Number(l.precio))}</span>
                    )}
                    {l.costo_actual === null && l.precio && (
                      <label className="flex cursor-pointer items-center gap-1 text-xs select-none">
                        <input type="checkbox" className="accent-accent" checked={l.actualizar_costo}
                          onChange={(e) => setL(l.uid, "actualizar_costo", e.target.checked)} />
                        Guardar como costo
                      </label>
                    )}
                  </div>
                )}
              </div>
            ))}

            <button type="button" className={BTN} onClick={() => setLineas((ls) => [...ls, vacia()])}>+ Agregar ítem</button>

            {/* Subtotales */}
            <div className="grid gap-3 border-t border-line pt-3 sm:grid-cols-4">
              <label className="text-sm">IVA ($)<input type="number" step="any" className={I} value={totalIva} onChange={(e) => setTotalIva(e.target.value)} /></label>
              <label className="text-sm">Percepciones ($)<input type="number" step="any" className={I} value={totalPerc} onChange={(e) => setTotalPerc(e.target.value)} /></label>
              <div className="self-end text-right text-sm sm:col-span-2">
                Subtotal {money(subtotalItems)} · <span className="text-base font-bold">Total {money(totalComprobante)}</span>
              </div>
            </div>
          </div>
        )}

        {/* Total manual (sin ítems) */}
        {!imputaStock && (
          <label className="block text-sm">
            Total del comprobante
            <input type="number" step="any" className={I + " max-w-xs"} placeholder="0.00" value={totalManual}
              onChange={(e) => setTotalManual(e.target.value)} />
          </label>
        )}

        {/* Acción */}
        <div className="flex items-center gap-3">
          <button
            className={BTN + " bg-accent text-accent-fg border-transparent"}
            disabled={busy}
            onClick={guardar}
          >
            {busy ? "Guardando…" : "Registrar comprobante"}
          </button>
          {msg && <span className={`text-sm ${msg.startsWith("✓") ? "text-green-600" : "text-muted"}`}>{msg}</span>}
        </div>

        {/* Aviso de costos actualizados */}
        {avisosCostos.length > 0 && (
          <div className="rounded-md border border-orange-300 bg-orange-50 p-3 dark:border-orange-700 dark:bg-orange-900/20">
            <p className="mb-2 text-sm font-semibold text-orange-700 dark:text-orange-400">Costos actualizados</p>
            <table className="w-full text-xs">
              <thead className="text-muted"><tr><th className="py-1 text-left">Producto</th><th className="py-1 text-right">Anterior</th><th className="py-1 text-right">Nuevo</th><th className="py-1 text-right">Diferencia</th></tr></thead>
              <tbody>
                {avisosCostos.map((a, i) => (
                  <tr key={i} className="border-t border-orange-200 dark:border-orange-800">
                    <td className="py-1">{a.nombre}</td>
                    <td className="py-1 text-right">{a.precio_anterior != null ? money(a.precio_anterior) : "—"}</td>
                    <td className="py-1 text-right font-semibold">{money(a.precio_nuevo)}</td>
                    <td className="py-1 text-right">
                      {a.precio_anterior != null
                        ? <span className={a.precio_nuevo > a.precio_anterior ? "text-orange-600" : "text-green-600"}>
                            {a.precio_nuevo > a.precio_anterior ? "+" : ""}{((a.precio_nuevo / a.precio_anterior - 1) * 100).toFixed(1)}%
                          </span>
                        : "nuevo"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ── Grilla de comprobantes ── */}
      <div className="space-y-2">
        <div className="flex flex-wrap gap-2">
          <select className={BTN} value={filtTipo} onChange={(e) => setFiltTipo(e.target.value)}>
            <option value="">Todos los comprobantes</option>
            {tiposEnLista.map((t) => (
              <option key={t} value={t}>
                {labelTipoComprobante(t)}{(TIPOS_COMPROBANTE as readonly string[]).includes(t) ? "" : ` (valor no estándar: ${t})`}
              </option>
            ))}
          </select>
          <select className={BTN} value={filtProv} onChange={(e) => setFiltProv(e.target.value)}>
            <option value="">Todos los proveedores</option>
            {provs.map((p) => <option key={p.id_proveedor} value={p.id_proveedor}>{p.razon_social}</option>)}
          </select>
          {(filtProv || filtTipo) && (
            <button className={BTN} onClick={() => { setFiltProv(""); setFiltTipo(""); }}>Limpiar</button>
          )}
          <span className="ml-auto self-center text-sm text-muted">{compsVisibles.length} / {comps.length} · <span className="font-semibold">{money(totalFiltrado)}</span></span>
        </div>

        <div className="overflow-x-auto rounded-lg border border-line bg-panel">
          <table className="w-full text-sm">
            <thead className="text-left text-muted">
              <tr>
                <th className="p-2">Fecha</th>
                <th className="p-2">Proveedor</th>
                <th className="p-2">Tipo</th>
                <th className="p-2">Número</th>
                <th className="p-2">Estado</th>
                <th className="p-2">Stock</th>
                <th className="p-2">Cuenta</th>
                <th className="p-2 text-right">Importe</th>
                <th className="p-2"></th>
              </tr>
            </thead>
            <tbody>
              {compsVisibles.map((c) => {
                const sentidoStock = sentidoAccion(c.accion_stock);
                const sentidoCta = sentidoAccion(c.accion_cta_cte);
                const aprobado = c.estado === "APROBADO";
                return (
                  <tr key={`${c.id_comprobante}-${refresco}`} className="border-t border-line hover:bg-hover">
                    <td className="p-2 whitespace-nowrap">{new Date(c.fecha_comprobante + "T12:00").toLocaleDateString("es-AR")}</td>
                    <td className="p-2">{c.proveedores?.razon_social ?? "—"}</td>
                    <td className="p-2">{labelTipoComprobante(c.tipo_comprobante)}</td>
                    <td className="p-2">{c.numero_comprobante}</td>
                    <td className="p-2">
                      <select className={I + " min-w-28"} value={aprobado ? "APROBADO" : "PENDIENTE"}
                        onChange={(e) => cambiarComp(c, { estado: e.target.value }, e.target.value === "APROBADO" ? "Aprobado" : "Pendiente")}>
                        <option value="PENDIENTE">Pendiente</option>
                        <option value="APROBADO">Aprobado</option>
                      </select>
                    </td>
                    <td className="p-2">
                      <select className={I + " min-w-28"} value={c.imputa_stock ? "on" : "off"}
                        onChange={(e) => cambiarComp(c, { imputa_stock: e.target.value === "on" }, `Stock: ${e.target.value === "on" ? (sentidoStock ?? "Sin regla") : "Sin acción"}`)}>
                        <option value="off">Sin acción</option>
                        <option value="on" disabled={!sentidoStock}>{sentidoStock ?? "Sin regla (a Revisión)"}</option>
                      </select>
                    </td>
                    <td className="p-2">
                      <select className={I + " min-w-28"} value={c.imputa_cta_cte ? "on" : "off"}
                        onChange={(e) => cambiarComp(c, { imputa_cta_cte: e.target.value === "on" }, `Cuenta: ${e.target.value === "on" ? (sentidoCta ?? "Sin regla") : "Sin acción"}`)}>
                        <option value="off">Sin acción</option>
                        <option value="on" disabled={!sentidoCta}>{sentidoCta ?? "Sin regla (a Revisión)"}</option>
                      </select>
                    </td>
                    <td className="p-2 text-right whitespace-nowrap">{money(Number(c.total_comprobante))}</td>
                    <td className="p-2">
                      <span className="inline-flex items-start gap-1">
                        <button className={BTN + " text-xs"} onClick={() => setEditandoComp(c.id_comprobante)}>Editar</button>
                        <BorrarComprobante id={c.id_comprobante} onListo={cargar} />
                      </span>
                    </td>
                  </tr>
                );
              })}
              {!compsVisibles.length && (
                <tr><td className="p-3 text-muted" colSpan={9}>{comps.length ? "Sin resultados." : "Todavía no hay comprobantes."}</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal editar comprobante existente */}
      {editandoComp != null && (
        <EditarComprobante
          idComprobante={editandoComp}
          onCerrar={() => setEditandoComp(null)}
          onListo={() => { setEditandoComp(null); cargar(); }}
        />
      )}
    </div>
  );
}
