"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { claveTipo, labelTipoComprobante, movimientoDeTipo } from "@/lib/tipos-comprobante";

// ─── Tipos ────────────────────────────────────────────────────────────────────
type Movimiento = "debe" | "haber" | "neutral";
type TipoComp = { id?: number; nombre: string; movimiento: Movimiento; es_custom?: boolean };
type Prov = { id_proveedor: number; razon_social: string; cuit: string | null; condicion_iva: string | null };
type Prod = { id_producto: number; nombre: string; codigo_interno: string; stock_actual: number };
type Linea = { uid: number; id_producto: number; nombre: string; costo: number; cantidad: number; iva: number; perc: number; ret: number; desc: number };
type Comp = {
  id_comprobante: number;
  tipo_comprobante: string;
  numero_comprobante: string;
  fecha_comprobante: string;
  total_comprobante: number;
  total_iva: number;
  total_percepciones: number;
  retenciones: number | null;
  estado: string;
  imputa_cta_cte: boolean;
  imputa_stock: boolean;
  accion_cta_cte: string | null; // regla del proveedor + tipo (null = sin regla)
  accion_stock: string | null;
  proveedores: { id_proveedor: number; razon_social: string; condicion_iva: string | null } | null;
};

// Opciones iniciales del desplegable de tipo. Los nombres son los que guarda la base.
const TIPOS_INICIALES: { nombre: string; etiqueta: string }[] = [
  { nombre: "FACTURA_A", etiqueta: "Factura A" },
  { nombre: "TRANSFERENCIA", etiqueta: "Transferencia" },
  { nombre: "RECIBO", etiqueta: "Recibo" },
  { nombre: "NOTA_CREDITO_A", etiqueta: "Nota de crédito A" },
  { nombre: "PRESUPUESTO_X", etiqueta: "Presupuesto X" },
  { nombre: "REMITO_X", etiqueta: "Remito X" },
  { nombre: "NO_VALIDO_FACTURA", etiqueta: "No válido como factura" },
  { nombre: "COMPROBANTE_INTERNO", etiqueta: "Comprobante interno" },
];
const ETIQUETA_INICIAL = Object.fromEntries(TIPOS_INICIALES.map((t) => [t.nombre, t.etiqueta]));

// Carpeta Drive: se muestran todos los tipos excepto listas, catálogos y precios.
const TIPO_EXCLUIDO = /LISTA|CATALOGO|PRECIO/i;

const I = "w-full rounded-md border border-line bg-panel px-3 py-2 text-sm outline-none focus:border-accent";
const BTN = "rounded-md border border-line px-3 py-2 text-sm font-medium hover:bg-hover";
const money = (n: number) => n.toLocaleString("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 2 });
const r2 = (n: number) => Math.round(n * 100) / 100;
const num = (s: string) => (Number.isFinite(Number(s)) ? Number(s) : 0);

let uidSeq = 0;
const sb = supabaseBrowser();

export default function GestionComprobantes() {
  // ── Catálogos ──
  const [tipos, setTipos] = useState<TipoComp[]>([]);
  const [provs, setProvs] = useState<Prov[]>([]);
  const [prodsAll, setProdsAll] = useState<Prod[]>([]);
  const [prodsAlias, setProdsAlias] = useState<Prod[]>([]);
  const [comps, setComps] = useState<Comp[]>([]);

  // ── Carga manual: cabecera ──
  const [tipo, setTipo] = useState("FACTURA_A");
  const [creandoTipo, setCreandoTipo] = useState(false);
  const [nuevoTipo, setNuevoTipo] = useState({ nombre: "", movimiento: "debe" as Movimiento });
  const [tipoMsg, setTipoMsg] = useState("");
  const [guardandoTipo, setGuardandoTipo] = useState(false);
  const [idProv, setIdProv] = useState("");
  const [creandoProv, setCreandoProv] = useState(false);
  const [nuevoProv, setNuevoProv] = useState({ razon_social: "", cuit: "" });
  const [guardandoProv, setGuardandoProv] = useState(false);
  const [numero, setNumero] = useState("");
  const [fecha, setFecha] = useState(new Date().toISOString().slice(0, 10));
  const [imputaCta, setImputaCta] = useState(true);
  const [imputaStock, setImputaStock] = useState(true);
  const [imputaCosto, setImputaCosto] = useState(false);

  // ── Carga manual: detalle de productos ──
  const [soloEsteProv, setSoloEsteProv] = useState(false);
  const [qProd, setQProd] = useState("");
  const [buscando, setBuscando] = useState(false);
  const [prodElegido, setProdElegido] = useState<Prod | null>(null);
  const [campos, setCampos] = useState({ costo: "", cantidad: "1", iva: "21", perc: "0", ret: "0", desc: "0" });
  const [lineas, setLineas] = useState<Linea[]>([]);

  // ── Estado UI carga ──
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  // ── Grilla ──
  const [filtCondicion, setFiltCondicion] = useState("");
  const [filtDesde, setFiltDesde] = useState("");
  const [filtHasta, setFiltHasta] = useState("");
  const [refresco, setRefresco] = useState(0);
  const [msgGrilla, setMsgGrilla] = useState("");

  // ── Balances ──
  const hoy = new Date();
  const [mes, setMes] = useState(`${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, "0")}`);
  const anio = hoy.getFullYear();

  // ─── Carga inicial ───────────────────────────────────────────────────────────
  // La tabla tiene RLS sin políticas: se lee por la API (service role), no desde el cliente del navegador.
  const cargarComps = useCallback(async () => {
    const r = await fetch("/api/admin/comprobantes?limit=5000");
    const j = await r.json().catch(() => null);
    if (!r.ok || !Array.isArray(j)) return setMsgGrilla(j?.error ?? "Error al cargar comprobantes");
    setComps(j as Comp[]);
  }, []);

  const cargarTodo = useCallback(async () => {
    const [tRes, pRes] = await Promise.all([
      fetch("/api/admin/tipos-comprobante").then((r) => r.json()).catch(() => []),
      sb.from("proveedores").select("id_proveedor,razon_social,cuit,condicion_iva").ilike("estado", "activo").order("razon_social"),
    ]);
    if (Array.isArray(tRes)) setTipos(tRes as TipoComp[]);
    if (!pRes.error) setProvs((pRes.data ?? []) as Prov[]);
    await cargarComps();
  }, [cargarComps]);

  useEffect(() => { cargarTodo(); }, [cargarTodo]);

  // Catálogo de productos: una sola vez
  useEffect(() => {
    sb.from("productos").select("id_producto,nombre,codigo_interno,stock_actual").eq("estado", "ACTIVO").order("nombre").limit(2000)
      .then(({ data }) => setProdsAll((data ?? []) as Prod[]));
  }, []);

  // Productos del proveedor elegido (alias), usados cuando está tildado "Filtrar del proveedor"
  useEffect(() => {
    if (!idProv) return setProdsAlias([]);
    sb.from("alias_producto_proveedor")
      .select("productos(id_producto,nombre,codigo_interno,stock_actual)")
      .eq("id_proveedor", parseInt(idProv))
      .then(({ data }) => {
        const prods = (data ?? [])
          .map((a: { productos: unknown }) => a.productos as Prod | null)
          .filter((p): p is Prod => !!p);
        setProdsAlias(prods);
      });
  }, [idProv]);

  // ─── Tipos ───────────────────────────────────────────────────────────────────
  // Lista del desplegable: iniciales + los que ya existan en la base (sin repetir).
  const opcionesTipo = useMemo(() => {
    const nombres = [...TIPOS_INICIALES.map((t) => t.nombre)];
    for (const t of tipos) if (!nombres.includes(t.nombre)) nombres.push(t.nombre);
    return nombres;
  }, [tipos]);

  const etiquetaTipo = (nombre: string) => ETIQUETA_INICIAL[nombre] ?? labelTipoComprobante(nombre);

  const movimientoDe = (nombre: string): Movimiento =>
    tipos.find((t) => t.nombre === nombre)?.movimiento ?? movimientoDeTipo(nombre);

  const movimiento = movimientoDe(tipo);

  async function crearTipo() {
    if (!nuevoTipo.nombre.trim()) return setTipoMsg("Ingresá el nombre.");
    setGuardandoTipo(true);
    const r = await fetch("/api/admin/tipos-comprobante", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nombre: nuevoTipo.nombre.trim().toUpperCase().replace(/\s+/g, "_"), movimiento: nuevoTipo.movimiento }),
    });
    const j = await r.json().catch(() => ({}));
    setGuardandoTipo(false);
    if (!r.ok) return setTipoMsg(j.error ?? "Error al crear el tipo");
    setTipos((ts) => [...ts, j as TipoComp]);
    setTipo(j.nombre);
    setCreandoTipo(false);
    setNuevoTipo({ nombre: "", movimiento: "debe" });
    setTipoMsg("");
  }

  // ─── Proveedor ───────────────────────────────────────────────────────────────
  const cuitProveedor = provs.find((p) => String(p.id_proveedor) === idProv)?.cuit ?? "";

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
    await cargarTodo();
    setIdProv(String(data.id_proveedor));
    setMsg("Proveedor creado.");
  }

  // ─── Detalle de productos ────────────────────────────────────────────────────
  const prodsParaBuscar = useMemo(() => {
    const base = soloEsteProv ? prodsAlias : prodsAll;
    const q = qProd.trim().toLowerCase();
    const lista = q ? base.filter((p) => p.nombre.toLowerCase().includes(q) || p.codigo_interno.toLowerCase().includes(q)) : base;
    return lista.slice(0, 8);
  }, [soloEsteProv, prodsAlias, prodsAll, qProd]);

  async function elegirProducto(p: Prod) {
    setProdElegido(p);
    setBuscando(false);
    setQProd("");
    // Costo sugerido: el último costo registrado del producto
    const { data } = await sb.from("precios").select("costo_unitario").eq("id_producto", p.id_producto).maybeSingle();
    setCampos((c) => ({ ...c, costo: data?.costo_unitario != null ? String(data.costo_unitario) : c.costo }));
  }

  function agregarLinea() {
    if (!prodElegido) return setMsg("Elegí un producto.");
    const cantidad = num(campos.cantidad);
    const costo = num(campos.costo);
    if (!(cantidad > 0)) return setMsg("La cantidad tiene que ser mayor a cero.");
    if (!(costo > 0)) return setMsg("Ingresá el costo unitario.");
    setLineas((ls) => [
      ...ls,
      {
        uid: ++uidSeq,
        id_producto: prodElegido.id_producto,
        nombre: prodElegido.nombre,
        costo,
        cantidad,
        iva: num(campos.iva),
        perc: num(campos.perc),
        ret: num(campos.ret),
        desc: num(campos.desc),
      },
    ]);
    setProdElegido(null);
    setCampos((c) => ({ ...c, costo: "", cantidad: "1" }));
    setMsg("");
  }

  // ─── Totales ─────────────────────────────────────────────────────────────────
  const baseLinea = (l: Linea) => l.cantidad * l.costo * (1 - l.desc / 100);
  const subtotal = r2(lineas.reduce((s, l) => s + baseLinea(l), 0));
  const totalIva = r2(lineas.reduce((s, l) => s + baseLinea(l) * l.iva / 100, 0));
  const totalPerc = r2(lineas.reduce((s, l) => s + baseLinea(l) * l.perc / 100, 0));
  const totalRet = r2(lineas.reduce((s, l) => s + baseLinea(l) * l.ret / 100, 0));
  // Total = subtotal + IVA + percepciones − retenciones (la retención la retiene el comprador, no se suma).
  const totalComprobante = r2(subtotal + totalIva + totalPerc - totalRet);

  // ─── Registrar ───────────────────────────────────────────────────────────────
  async function registrar() {
    if (!idProv) return setMsg("Seleccioná un proveedor.");
    if (!numero.trim()) return setMsg("Ingresá el número de comprobante.");
    if (!lineas.length) return setMsg("Agregá al menos un producto.");

    if (!window.confirm(`¿Registrar ${etiquetaTipo(tipo)} ${numero.trim()} por ${money(totalComprobante)}?`)) return;

    setBusy(true);
    setMsg("Guardando…");
    const r = await fetch("/api/admin/comprobantes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id_proveedor: parseInt(idProv),
        tipo_comprobante: tipo,
        movimiento_tipo: movimiento,
        numero_comprobante: numero.trim(),
        fecha_comprobante: fecha,
        subtotal,
        total_iva: totalIva,
        total_percepciones: totalPerc,
        retenciones: totalRet,
        total_comprobante: totalComprobante,
        imputa_cta_cte: imputaCta,
        imputa_stock: imputaStock,
        items: lineas.map((l) => ({
          id_producto: l.id_producto,
          descripcion: l.nombre,
          cantidad: l.cantidad,
          precio_unitario: l.costo,
          descuento_pct: l.desc,
          actualizar_costo: imputaCosto,
        })),
      }),
    });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) return setMsg(j.error ?? "Error al guardar");

    setNumero("");
    setLineas([]);
    setMsg("✓ Comprobante registrado correctamente.");
    cargarComps();
  }

  // ─── Grilla ──────────────────────────────────────────────────────────────────
  const condiciones = useMemo(
    () => [...new Set(comps.map((c) => c.proveedores?.condicion_iva).filter((x): x is string => !!x))].sort(),
    [comps]
  );

  const compsGrilla = useMemo(() => comps.filter((c) => {
    if (TIPO_EXCLUIDO.test(c.tipo_comprobante)) return false;
    if (filtCondicion && c.proveedores?.condicion_iva !== filtCondicion) return false;
    if (filtDesde && c.fecha_comprobante < filtDesde) return false;
    if (filtHasta && c.fecha_comprobante > filtHasta) return false;
    return true;
  }), [comps, filtCondicion, filtDesde, filtHasta]);

  // Sentido de Stock/Cuenta: lo fija la regla del proveedor + tipo (accion_*). Sin regla -> null (va a Revisión).
  const sentidoAccion = (accion: string | null | undefined): "Suma" | "Resta" | null =>
    accion === "suma" ? "Suma" : accion === "resta" ? "Resta" : null;

  // Cada cambio de la grilla pide confirmación antes de guardarse.
  async function cambiarComp(c: Comp, cambios: Partial<Record<"estado" | "imputa_stock" | "imputa_cta_cte", string | boolean>>, etiqueta: string) {
    if (!window.confirm(`¿Confirmar: ${etiquetaTipo(c.tipo_comprobante)} ${c.numero_comprobante} → ${etiqueta}?`)) {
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
      setMsgGrilla(j.error ?? "Error al guardar el cambio");
      setRefresco((n) => n + 1);
      return;
    }
    setMsgGrilla("✓ Cambio guardado.");
    cargarComps();
  }

  // ─── Balances ────────────────────────────────────────────────────────────────
  const vigentes = (lista: Comp[]) => lista.filter((c) => c.estado !== "ANULADO");
  function resumen(lista: Comp[]) {
    const suma = (f: (c: Comp) => number) => r2(lista.reduce((s, c) => s + f(c), 0));
    return {
      facturasA: suma((c) => (claveTipo(c.tipo_comprobante) === "FACTURA_A" ? Number(c.total_comprobante) : 0)),
      ncA: suma((c) => (claveTipo(c.tipo_comprobante) === "NOTA_CREDITO_A" ? Number(c.total_comprobante) : 0)),
      percepcion: suma((c) => Number(c.total_percepciones) || 0),
      retencion: suma((c) => Number(c.retenciones) || 0),
      iva: suma((c) => Number(c.total_iva) || 0),
    };
  }
  const compsMes = useMemo(() => vigentes(comps).filter((c) => c.fecha_comprobante.startsWith(mes)), [comps, mes]);
  const compsAnio = useMemo(() => vigentes(comps).filter((c) => c.fecha_comprobante.startsWith(String(anio))), [comps, anio]);
  const resMes = resumen(compsMes);
  const resAnio = resumen(compsAnio);

  const indicadores = (r: ReturnType<typeof resumen>) => [
    { label: "Total facturas A", valor: r.facturasA },
    { label: "Total notas de crédito A", valor: r.ncA },
    { label: "Total percepción", valor: r.percepcion },
    { label: "Total retención", valor: r.retencion },
    { label: "Total IVA", valor: r.iva },
  ];

  // ─── Render ──────────────────────────────────────────────────────────────────
  return (
    <div className="space-y-6">
      {/* ── 1. Carga manual ── */}
      <section className="space-y-4 rounded-lg border border-line bg-panel p-4">
        <h2 className="text-lg font-semibold">Carga manual</h2>

        <div className="grid gap-3 sm:grid-cols-3">
          <label className="text-sm">
            Tipo de comprobante
            <div className="flex gap-2">
              <select className={I} value={tipo} onChange={(e) => {
                if (e.target.value === "__nuevo__") setCreandoTipo(true);
                else { setTipo(e.target.value); setCreandoTipo(false); }
              }}>
                {opcionesTipo.map((n) => <option key={n} value={n}>{etiquetaTipo(n)}</option>)}
                <option value="__nuevo__">+ Crear tipo…</option>
              </select>
            </div>
          </label>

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

        {creandoTipo && (
          <div className="grid gap-2 rounded-md border border-line bg-hover p-3 sm:grid-cols-4">
            <label className="text-xs font-semibold sm:col-span-4">Nuevo tipo de comprobante</label>
            <input className={I + " sm:col-span-2"} placeholder="Nombre (ej. ORDEN_COMPRA)" value={nuevoTipo.nombre}
              onChange={(e) => setNuevoTipo((v) => ({ ...v, nombre: e.target.value }))} />
            <select className={I} value={nuevoTipo.movimiento} onChange={(e) => setNuevoTipo((v) => ({ ...v, movimiento: e.target.value as Movimiento }))}>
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

        {/* Tres acciones independientes */}
        <div className="flex flex-wrap gap-4 rounded-md border border-line p-3">
          <label className="flex cursor-pointer items-center gap-2 text-sm select-none">
            <input type="checkbox" className="size-4 accent-accent" checked={imputaCta} onChange={(e) => setImputaCta(e.target.checked)} />
            <span>Acción en cuenta corriente</span>
            <span className="text-xs text-muted">({movimiento === "debe" ? "suma" : movimiento === "haber" ? "resta" : "sin efecto"})</span>
          </label>
          <label className="flex cursor-pointer items-center gap-2 text-sm select-none">
            <input type="checkbox" className="size-4 accent-accent" checked={imputaStock} onChange={(e) => setImputaStock(e.target.checked)} />
            <span>Acción en stock</span>
          </label>
          <label className="flex cursor-pointer items-center gap-2 text-sm select-none">
            <input type="checkbox" className="size-4 accent-accent" checked={imputaCosto} onChange={(e) => setImputaCosto(e.target.checked)} />
            <span>Acción en costo</span>
          </label>
        </div>

        {/* Detalle de productos */}
        <div className="space-y-3 rounded-md border border-line p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-medium">Detalle de productos</p>
            <div className="flex items-center gap-4 text-xs">
              <label className="flex cursor-pointer items-center gap-2 select-none">
                <input type="checkbox" className="accent-accent" checked={soloEsteProv} onChange={(e) => setSoloEsteProv(e.target.checked)} />
                Filtrar del proveedor
              </label>
              <a href="/panel/productos/nuevo" target="_blank" rel="noreferrer" className="underline text-accent">+ Crear producto nuevo</a>
            </div>
          </div>

          <div className="grid items-start gap-2 sm:grid-cols-12">
            <div className="relative sm:col-span-4">
              {prodElegido ? (
                <div className="flex items-center gap-2 rounded-md border border-line bg-panel px-3 py-2 text-sm">
                  <span className="flex-1 truncate">{prodElegido.nombre}</span>
                  <button type="button" className="text-muted hover:text-fg" onClick={() => setProdElegido(null)}>✕</button>
                </div>
              ) : (
                <>
                  <input className={I} placeholder="Buscar producto…" value={qProd}
                    onFocus={() => setBuscando(true)} onChange={(e) => { setQProd(e.target.value); setBuscando(true); }} />
                  {buscando && prodsParaBuscar.length > 0 && (
                    <ul className="absolute z-20 mt-1 w-full overflow-hidden rounded-lg border border-line bg-panel shadow-lg">
                      {prodsParaBuscar.map((p) => (
                        <li key={p.id_producto}>
                          <button type="button" className="flex w-full justify-between px-3 py-2 text-left text-xs hover:bg-hover"
                            onMouseDown={(e) => { e.preventDefault(); elegirProducto(p); }}>
                            <span>{p.nombre}</span>
                            <span className="text-muted">stock {Number(p.stock_actual)}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              )}
            </div>
            <label className="text-xs text-muted sm:col-span-1">Costo unit.
              <input type="number" step="any" className={I} value={campos.costo} onChange={(e) => setCampos((c) => ({ ...c, costo: e.target.value }))} />
            </label>
            <label className="text-xs text-muted sm:col-span-1">Cantidad
              <input type="number" step="any" className={I} value={campos.cantidad} onChange={(e) => setCampos((c) => ({ ...c, cantidad: e.target.value }))} />
            </label>
            <label className="text-xs text-muted sm:col-span-1">% IVA
              <input type="number" step="any" className={I} value={campos.iva} onChange={(e) => setCampos((c) => ({ ...c, iva: e.target.value }))} />
            </label>
            <label className="text-xs text-muted sm:col-span-1">% Percep.
              <input type="number" step="any" className={I} value={campos.perc} onChange={(e) => setCampos((c) => ({ ...c, perc: e.target.value }))} />
            </label>
            <label className="text-xs text-muted sm:col-span-1">% Retenc.
              <input type="number" step="any" className={I} value={campos.ret} onChange={(e) => setCampos((c) => ({ ...c, ret: e.target.value }))} />
            </label>
            <label className="text-xs text-muted sm:col-span-1">% Desc.
              <input type="number" step="any" className={I} value={campos.desc} onChange={(e) => setCampos((c) => ({ ...c, desc: e.target.value }))} />
            </label>
            <button type="button" className={BTN + " sm:col-span-2 self-end"} onClick={agregarLinea}>Agregar</button>
          </div>

          {lineas.length > 0 && (
            <div className="overflow-x-auto rounded-md border border-line">
              <table className="w-full text-xs">
                <thead className="bg-hover text-left text-muted">
                  <tr>
                    <th className="p-2">Producto</th>
                    <th className="p-2 text-right">Costo</th>
                    <th className="p-2 text-right">Cant.</th>
                    <th className="p-2 text-right">% IVA</th>
                    <th className="p-2 text-right">% Percep.</th>
                    <th className="p-2 text-right">% Retenc.</th>
                    <th className="p-2 text-right">% Desc.</th>
                    <th className="p-2 text-right">Subtotal</th>
                    <th className="p-2"></th>
                  </tr>
                </thead>
                <tbody>
                  {lineas.map((l) => (
                    <tr key={l.uid} className="border-t border-line">
                      <td className="p-2">{l.nombre}</td>
                      <td className="p-2 text-right">{money(l.costo)}</td>
                      <td className="p-2 text-right">{l.cantidad}</td>
                      <td className="p-2 text-right">{l.iva}</td>
                      <td className="p-2 text-right">{l.perc}</td>
                      <td className="p-2 text-right">{l.ret}</td>
                      <td className="p-2 text-right">{l.desc}</td>
                      <td className="p-2 text-right">{money(baseLinea(l))}</td>
                      <td className="p-2 text-right">
                        <button type="button" className="text-muted hover:text-fg" onClick={() => setLineas((ls) => ls.filter((x) => x.uid !== l.uid))}>✕</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Totales */}
          <div className="grid gap-2 border-t border-line pt-3 text-sm sm:grid-cols-5">
            <div><div className="text-xs text-muted">Subtotal</div><div className="font-semibold">{money(subtotal)}</div></div>
            <div><div className="text-xs text-muted">Total percepción</div><div className="font-semibold">{money(totalPerc)}</div></div>
            <div><div className="text-xs text-muted">Total retención</div><div className="font-semibold">{money(totalRet)}</div></div>
            <div><div className="text-xs text-muted">Total IVA</div><div className="font-semibold">{money(totalIva)}</div></div>
            <div><div className="text-xs text-muted">Total del comprobante</div><div className="text-base font-bold">{money(totalComprobante)}</div></div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button className={BTN + " border-transparent bg-accent text-accent-fg"} disabled={busy} onClick={registrar}>
            {busy ? "Guardando…" : "Registrarlo"}
          </button>
          {msg && <span className={`text-sm ${msg.startsWith("✓") ? "text-green-600" : "text-muted"}`}>{msg}</span>}
        </div>
      </section>

      {/* ── 2. Grilla ── */}
      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Grilla de comprobantes</h2>
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-xs text-muted">Tipo de proveedor
            <select className={BTN + " block"} value={filtCondicion} onChange={(e) => setFiltCondicion(e.target.value)}>
              <option value="">Todos</option>
              {condiciones.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </label>
          <label className="text-xs text-muted">Desde
            <input type="date" className={BTN + " block"} value={filtDesde} onChange={(e) => setFiltDesde(e.target.value)} />
          </label>
          <label className="text-xs text-muted">Hasta
            <input type="date" className={BTN + " block"} value={filtHasta} onChange={(e) => setFiltHasta(e.target.value)} />
          </label>
          {(filtCondicion || filtDesde || filtHasta) && (
            <button className={BTN} onClick={() => { setFiltCondicion(""); setFiltDesde(""); setFiltHasta(""); }}>Limpiar</button>
          )}
          <span className="ml-auto self-center text-sm text-muted">{compsGrilla.length} comprobantes</span>
        </div>
        {msgGrilla && <p className="text-sm text-muted">{msgGrilla}</p>}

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
              </tr>
            </thead>
            <tbody>
              {compsGrilla.map((c) => {
                const sentidoStock = sentidoAccion(c.accion_stock);
                const sentidoCta = sentidoAccion(c.accion_cta_cte);
                return (
                  <tr key={`${c.id_comprobante}-${refresco}`} className="border-t border-line hover:bg-hover">
                    <td className="p-2 whitespace-nowrap">{new Date(c.fecha_comprobante + "T12:00").toLocaleDateString("es-AR")}</td>
                    <td className="p-2">{c.proveedores?.razon_social ?? "—"}</td>
                    <td className="p-2">{etiquetaTipo(c.tipo_comprobante)}</td>
                    <td className="p-2">{c.numero_comprobante}</td>
                    <td className="p-2">
                      <select className={I + " min-w-28"} value={c.estado === "APROBADO" ? "APROBADO" : "PENDIENTE"}
                        onChange={(e) => cambiarComp(c, { estado: e.target.value }, e.target.value === "APROBADO" ? "Aprobado" : "Pendiente")}>
                        <option value="PENDIENTE">Pendiente</option>
                        <option value="APROBADO">Aprobado</option>
                      </select>
                    </td>
                    <td className="p-2">
                      <select className={I + " min-w-28"} value={c.imputa_stock ? "on" : "off"} title={sentidoStock ? undefined : "Sin regla del proveedor para este tipo: va a Revisión"}
                        onChange={(e) => cambiarComp(c, { imputa_stock: e.target.value === "on" }, `Stock: ${e.target.value === "on" ? (sentidoStock ?? "Sin regla") : "Sin acción"}`)}>
                        <option value="off">Sin acción</option>
                        <option value="on" disabled={!sentidoStock}>{sentidoStock ?? "Sin regla (a Revisión)"}</option>
                      </select>
                    </td>
                    <td className="p-2">
                      <select className={I + " min-w-28"} value={c.imputa_cta_cte ? "on" : "off"} title={sentidoCta ? undefined : "Sin regla del proveedor para este tipo: va a Revisión"}
                        onChange={(e) => cambiarComp(c, { imputa_cta_cte: e.target.value === "on" }, `Cuenta: ${e.target.value === "on" ? (sentidoCta ?? "Sin regla") : "Sin acción"}`)}>
                        <option value="off">Sin acción</option>
                        <option value="on" disabled={!sentidoCta}>{sentidoCta ?? "Sin regla (a Revisión)"}</option>
                      </select>
                    </td>
                    <td className="p-2 text-right whitespace-nowrap">{money(Number(c.total_comprobante))}</td>
                  </tr>
                );
              })}
              {!compsGrilla.length && (
                <tr><td className="p-3 text-muted" colSpan={8}>{comps.length ? "Sin resultados." : "Todavía no hay comprobantes."}</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* ── 3. Registros y balances ── */}
      <section className="space-y-4">
        <h2 className="text-lg font-semibold">Registros y balances</h2>

        <div className="rounded-lg border border-line bg-panel p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold">Mensual</p>
            <input type="month" className={BTN} value={mes} onChange={(e) => setMes(e.target.value)} />
          </div>
          <table className="w-full text-sm">
            <tbody>
              {indicadores(resMes).map((i) => (
                <tr key={i.label} className="border-t border-line">
                  <td className="p-2">{i.label}</td>
                  <td className="p-2 text-right font-semibold">{money(i.valor)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="rounded-lg border border-line bg-panel p-4 space-y-3">
          <p className="text-sm font-semibold">Balance parcial {anio}</p>
          <table className="w-full text-sm">
            <tbody>
              {indicadores(resAnio).map((i) => (
                <tr key={i.label} className="border-t border-line">
                  <td className="p-2">{i.label}</td>
                  <td className="p-2 text-right font-semibold">{money(i.valor)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
