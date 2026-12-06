"use client";
// Vista única de productos y stock del panel (antes había dos: /panel/stock era una tabla de solo lectura).
// Quedó esta porque tiene más funcionalidad (filtros, publicación, edición, duplicados); /panel/stock redirige acá.
// Entran los permisos "productos" y "stock"; editar exige alguno de los casilleros productos.* (lib/secciones.ts).
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/client";
import { gruposDuplicados } from "@/lib/duplicados";
import { opcionesPresentacion, costoConDescuento, costoConImpuestos, difiereDeLista, esDiferenciaIVA, IVA_PCT, margenDe, margenSugerido, pctReventa, precioARevisar, precioPublico, precioReventa, precioSugerido, presentacionFraccion, PCT_REVENTA, IDS_ENVASES, etiquetaPresentacion, nombreHijo, costoBolsaLimpio } from "@/lib/reglas-precios";
import ProductoForm from "@/components/panel/ProductoForm";
import { aplicarCostoBase, propagarDependientes } from "@/lib/costo-cliente";
import { totalYAlta } from "@/lib/calculos-costos";
import { traerTodo } from "@/lib/supabase/todo";
import { mensajeError } from "@/lib/mensaje-error";

const sb = supabaseBrowser();

type Form = {
  id_producto?: number;
  codigo_interno: string;
  codigo_ean?: string | null;
  nombre: string;
  categoria: string;
  marca: string;
  descripcion: string;
  imagen_url: string;
  tiene_iva: boolean;
  percepcion_pct: number;
  retencion_pct: number;
  descuento_pct: number;
  costo_base?: number | null;
  iva_pct?: number | null;
  comprar: number;
  es_insumo: boolean;
  seccion?: string;
  ingresos_base?: number | null;
  ingresos_base_hasta?: string | null;
  es_fraccion: boolean;
  tipo_fraccion: string;
  cantidad_fraccion?: number | null;
  id_producto_padre?: number | null;
  stock_actual: number;
  stock_minimo: number;
  estado: string;
  visible_web: boolean;
  costo_unitario: number;
  precio_publico: number;
  precio_reventa: number;
  margen_publico: number;
  precio_referencia?: boolean;
  fecha_actualizacion?: string | null;
  usuario_actualizacion?: string | null;
};

const vacio: Form = {
  codigo_interno: "", nombre: "", categoria: "", marca: "", descripcion: "",
  imagen_url: "", tiene_iva: true, percepcion_pct: 0, retencion_pct: 0, descuento_pct: 0, comprar: 0, es_insumo: false, es_fraccion: false, tipo_fraccion: "",
  stock_actual: 0, stock_minimo: 0, estado: "ACTIVO", visible_web: false,
  costo_unitario: 0, precio_publico: 0, precio_reventa: 0, margen_publico: 0,
};

export type Filtro = "todos" | "alza" | "revisar" | "lista" | "bajo" | "stockbajo" | "negativo" | "referencia" | "ocultos" | "visibles" | "sinprecio" | "sincosto" | "inactivos" | "duplicados" | "comprar";
const POR_PAGINA = 50;
type Baja = { fuente: string; documento: string | null; proveedor: string | null; fecha: string; costo: number; variacion_pct: number; descuento_pct?: number | null };
type Vinculo = { id_producto: number | null; id_proveedor: number | null };
type DecisionBaja = "APLICADA" | "OFERTA" | "MANTENER" | "ERROR";
const FILTROS: { k: Filtro; t: string; f: (i: Form) => boolean }[] = [
  { k: "alza", t: "⚠ Costo web más bajo", f: () => false }, // último comprobante o lista MÁS CARO que el costo registrado (v_costos_subieron): prioridad máxima
  { k: "todos", t: "Todos", f: () => true },
  { k: "revisar", t: "Precio a revisar", f: () => false },
  { k: "lista", t: "Costo ≠ lista", f: () => false }, // con el último precio de lista (historial_costos_producto) // con los márgenes (precioARevisar en lib/reglas-precios.ts)
  { k: "bajo", t: "Costo bajó", f: () => false }, // último comprobante o lista más barato que el costo: se confirma (v_costos_bajaron)
  { k: "stockbajo", t: "Stock bajo", f: (i) => i.estado === "ACTIVO" && i.stock_actual <= i.stock_minimo },
  { k: "negativo", t: "Stock negativo", f: (i) => i.stock_actual < 0 },
  { k: "referencia", t: "Precio de referencia", f: (i) => !!i.precio_referencia },
  { k: "ocultos", t: "Sin publicar", f: (i) => !i.visible_web },
  { k: "visibles", t: "Publicados", f: (i) => i.visible_web },
  { k: "sinprecio", t: "Sin precio", f: (i) => i.precio_publico <= 0 },
  { k: "sincosto", t: "Sin costo", f: (i) => i.costo_unitario <= 0 },
  { k: "inactivos", t: "Inactivos", f: (i) => i.estado !== "ACTIVO" },
  { k: "duplicados", t: "Duplicados", f: () => false },
  { k: "comprar", t: "Para comprar", f: (i) => (i.comprar ?? 0) > 0 },
];

// Categorías exactas tal como están cargadas en productos.categoria.
const CATEGORIAS = ["ALIMENTOS", "ARTÍCULOS", "QUÍMICOS"] as const;
// Ly: secciones de la tienda, en su orden (con Limpieza y entorno desplegado).
const SECCIONES = [
  "Fraccionados",
  "Alimentos balanceados",
  "Cachorros",
  "Perros",
  "Gatos",
  "Gatitos",
  "Otros animales",
  "Accesorios para mascotas",
  "Artículos de limpieza",
  "Artículos para el jardín",
  "Artículos para pileta",
  "Saphirus",
  "Walker",
] as const;
// Rótulo y nombre de las presentaciones: ver etiquetaPresentacion / nombreHijo en lib/reglas-precios.ts.

const input = "w-full rounded-md border border-line bg-panel px-3 py-2 text-sm outline-none focus:border-accent";
const btn = "rounded-md border border-line px-3 py-2 text-sm hover:bg-hover";
const selectCls = "rounded border border-line bg-panel px-2 py-1 text-sm";

function CeldaEditable({ valor, onGuardar, tipo = "number" }: { valor: unknown; onGuardar: (v: string) => void; tipo?: "number" | "boolean" }) {
  const [v, setV] = useState(String(valor));
  // Al cambiar el valor de origen, se reinicia el borrador (ajuste de estado durante el render, sin efecto).
  const [valorPrevio, setValorPrevio] = useState(valor);
  if (valor !== valorPrevio) { setValorPrevio(valor); setV(String(valor)); }
  return (
    <input type={tipo === "number" ? "number" : "text"} 
      className="w-full bg-transparent text-right outline-none focus:bg-hover px-1" 
      value={v} onChange={(e) => setV(e.target.value)} onBlur={() => onGuardar(v)} />
  );
}

export default function ProductosCliente({ filtroInicial = "todos" }: { filtroInicial?: Filtro }) {
  const [items, setItems] = useState<Form[]>([]);
  const [cobertura, setCobertura] = useState("30");
  // Foto efectiva: la propia; si el hijo no tiene, la del padre (solo en pantalla, no cambia la base).
  const imagenEfectiva = (p: Form) =>
    p.imagen_url || (p.id_producto_padre ? items.find((x) => x.id_producto === p.id_producto_padre)?.imagen_url ?? "" : "");
  const [q, setQ] = useState("");
  const [filtro, setFiltro] = useState<Filtro>(filtroInicial);
  // Ly: la pantalla de productos abre en vista venta (Producto venta); el admin cambia a Costos con el selector.
  const [uso, setUso] = useState<"ctos" | "vtas">("vtas");
  const [categoria, setCategoria] = useState<string>("");
  // Presentaciones hijas (x1, x3, x5). Existentes = hijos reales en la base. Marcas pendientes = solo en pantalla, todavía no crean nada.
  const presPorPadre = useMemo(() => {
    const m = new Map<number, Set<number>>();
    for (const x of items) {
      if (x.id_producto_padre && x.cantidad_fraccion) {
        if (!m.has(x.id_producto_padre)) m.set(x.id_producto_padre, new Set());
        m.get(x.id_producto_padre)!.add(Number(x.cantidad_fraccion));
      }
    }
    return m;
  }, [items]);
  // Casilla xN faltante de la grilla: primero abre la vista previa con el cálculo; el hijo se crea solo al confirmar. Requiere "Cant." cargada en el padre.
  const [vistaPrevia, setVistaPrevia] = useState<{ p: Form; n: number } | null>(null);
  function abrirVistaPreviaFraccion(p: Form, n: number) {
    if (!can("productos.datos")) return;
    if (!(p.cantidad_fraccion && p.cantidad_fraccion > 0)) {
      window.alert(`Primero completá el campo "Cant." de "${p.nombre}" en la grilla (cantidad base del fraccionamiento) y después tildá x${n}.`);
      return;
    }
    setVistaPrevia({ p, n });
  }
  async function confirmarFraccionGrilla() {
    if (!vistaPrevia) return;
    const { p, n } = vistaPrevia;
    setVistaPrevia(null);
    if (!(p.cantidad_fraccion && p.cantidad_fraccion > 0)) return;
    const pr = presentacionFraccion(margenes, { costoBolsa: costoBolsaLimpio(p), contenidoBolsa: p.cantidad_fraccion, n, categoria: p.categoria, tipo: p.tipo_fraccion || null, impuestos: p, envases });
    try {
      const res = await fetch("/api/stock/nuevo", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fraccion: { nombre: nombreHijo(p.nombre, p.categoria, n, p.tipo_fraccion), cantidad: n, costo: pr.costo, precioPublico: pr.precio, precioReventa: pr.reventa }, id_producto_padre: p.id_producto }),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? `HTTP ${res.status}`);
      setMsg(`Creada x${n} de ${p.nombre} (con la foto del padre).`);
      cargar();
    } catch (e) {
      setMsg(`Error creando x${n} de ${p.nombre}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  const [pagina, setPagina] = useState(0);
  const [ordenComprar, setOrdenComprar] = useState<"none" | "desc" | "asc">("none");
  const [sel, setSel] = useState<Set<number>>(new Set());
  // form: edición de un producto existente. nuevo: alta con el formulario único (components/panel/ProductoForm).
  const [form, setForm] = useState<Form | null>(null);
  const [nuevo, setNuevo] = useState(false);
  const [msg, setMsg] = useState("");
  const [acc, setAcc] = useState<{ rol: string; permisos: string[] } | null>(null);
  const [margenes, setMargenes] = useState<{ categoria: string; presentacion: string; margen: number }[]>([]);
  const [envases, setEnvases] = useState<Record<number, number>>({}); // Total Y actual de los envases de químicos (solo lectura)
  // Último precio de lista por producto (historial_costos_producto, tipo_fuente 'lista').
  const [listas, setListas] = useState<Map<number, { precio: number; fecha: string }>>(new Map());
  // Bajas de costo sin decidir (v_costos_bajaron): no se aplican solas.
  const [bajas, setBajas] = useState<Map<number, Baja>>(new Map());
  const [alzas, setAlzas] = useState<Map<number, Baja>>(new Map());
  const [cambios, setCambios] = useState<{ fecha: string; id_producto: number; texto: string; usuario: string }[]>([]);
  const [verCambios, setVerCambios] = useState(false);
  const [yo, setYo] = useState("");
  // Filtro por proveedor: productos vinculados por alias, compras (items_compra) o listas (historial_costos_producto).
  const [proveedores, setProveedores] = useState<{ id: number; nombre: string }[]>([]);
  const [provDe, setProvDe] = useState<Map<number, Set<number>>>(new Map());
  const [prov, setProv] = useState(0);
  // Modo conteo: stock y costo editables en la tabla (estoqueo o cambio de costos de un proveedor de corrido).
  const [rapido, setRapido] = useState(false);
  const router = useRouter();
  // Sello de "última modificación": se agrega a cada cambio de producto hecho desde el panel.
  const sello = () => ({ fecha_actualizacion: new Date().toISOString(), usuario_actualizacion: yo || null });

  // Administrador: todo. Vendedor: solo los casilleros tildados en Usuarios y permisos.
  const can = (k: string) => !!acc && (acc.rol === "administrador" || acc.permisos.includes(k));
  // Márgenes (porcentajes de ganancia): solo administrador, en la grilla y en el modal.
  const esAdmin = acc?.rol === "administrador";
  // Con solo el permiso "stock" la vista es de consulta.
  const puedeEditar = ["productos.datos", "productos.imagen", "productos.stock", "productos.publicar", "productos.precios", "productos.costos"].some(can);

  async function cargar() {
    // Sin permiso de costos no se consulta la tabla precios (trae el costo): se leen solo los precios de venta.
    const [p, pr, sug] = await Promise.all([
      traerTodo<Record<string, unknown>>((a, b) => sb.from("productos").select("*").order("nombre").order("id_producto").range(a, b)),
      traerTodo<Record<string, unknown>>((a, b) => (can("productos.costos") ? sb.from("precios").select("*") : sb.from("panel_productos").select("id_producto,precio_publico,precio_reventa")).order("id_producto").range(a, b)),
      traerTodo<{ id_producto: number; sugerido: number }>((a, b) => sb.from("v_compra_sugerida").select("id_producto,sugerido").order("id_producto").range(a, b)),
    ]);
    if (p.error) return setMsg(p.error.message);
    const precios = new Map((pr.data ?? []).map((x) => [x.id_producto, x] as [unknown, Record<string, unknown>]));
    const compra = new Map((sug.data ?? []).map((x) => [x.id_producto, Number(x.sugerido ?? 0)]));
    setItems(
      ((p.data ?? []) as Partial<Form>[]).map((x) => ({
        ...vacio,
        ...x,
        marca: x.marca ?? "", descripcion: x.descripcion ?? "",
        imagen_url: x.imagen_url ?? "", tipo_fraccion: x.tipo_fraccion ?? "",
        // "Costo" de la grilla = COSTO BASE limpio (sin descuento, IVA ni percepciones); los impuestos se suman al calcular precios y márgenes.
        // Sin costo base cargado se usa el valor guardado en precios (compatibilidad).
        costo_unitario: Number(x.costo_base) > 0 ? Number(x.costo_base) : Number(precios.get(x.id_producto)?.costo_unitario ?? 0),
        precio_publico: Number(precios.get(x.id_producto)?.precio_publico ?? 0),
        precio_reventa: Number(precios.get(x.id_producto)?.precio_reventa ?? 0),
        margen_publico: Number(precios.get(x.id_producto)?.margen_publico ?? 0),
        stock_actual: Number(x.stock_actual), stock_minimo: Number(x.stock_minimo),
        percepcion_pct: Number(x.percepcion_pct ?? 0), retencion_pct: Number(x.retencion_pct ?? 0),
        descuento_pct: Number(x.descuento_pct ?? 0),
        comprar: Number(compra.get(Number(x.id_producto)) ?? 0),
      }))
    );
  }
  useEffect(() => {
    (async () => {
      const { data: { user } } = await sb.auth.getUser();
      const { data } = await sb.from("perfiles").select("rol,permisos").eq("id", user?.id ?? "").single();
      setYo(user?.email ?? "");
      setAcc({ rol: data?.rol ?? "cliente", permisos: data?.permisos ?? [] });
    })();
    sb.from("configuracion").select("valor").eq("clave", "cobertura_compra_dias").maybeSingle()
      .then((r) => { if (r.data?.valor) setCobertura(String(r.data.valor)); });
  }, []);

  // Crea propuestas de compra para lo sugerido (sin duplicar las que ya están pendientes).
  async function crearPropuestas() {
    const conSugerido = filtrados.filter((p) => (p.comprar ?? 0) > 0 && p.id_producto);
    if (conSugerido.length === 0) return;
    const pend = await sb.from("propuestas_compra").select("id_producto").eq("estado", "PENDIENTE");
    if (pend.error) return setMsg(pend.error.message);
    const ya = new Set((pend.data ?? []).map((x) => x.id_producto));
    const filas = conSugerido
      .filter((p) => !ya.has(p.id_producto))
      .map((p) => ({
        id_producto: p.id_producto!,
        cantidad_sugerida: p.comprar,
        motivo: `Sugerido por rotación (cobertura ${cobertura} días)`,
        estado: "PENDIENTE",
      }));
    if (filas.length === 0) return setMsg("Ya hay propuestas pendientes para esos productos.");
    const r = await sb.from("propuestas_compra").insert(filas);
    if (r.error) return setMsg(r.error.message);
    setMsg(`${filas.length} propuestas creadas.`);
  }

  // Cobertura de compra: se guarda en configuracion y se recalcula la sugerencia.
  async function guardarCobertura() {
    const n = Math.max(1, Math.min(365, Math.round(Number(cobertura) || 30)));
    setCobertura(String(n));
    const r = await sb.from("configuracion").upsert({ clave: "cobertura_compra_dias", valor: String(n) }, { onConflict: "clave" });
    if (r.error) return setMsg(r.error.message);
    await cargar();
  }
  useEffect(() => {
    if (!acc) return;
    cargar();
    if (can("productos.costos")) traerTodo<{ id_producto: number; precio_unitario: number; fecha_documento: string }>((a, b) => sb.from("historial_costos_producto")
      .select("id_producto,precio_unitario,fecha_documento").eq("tipo_fuente", "lista").order("fecha_documento", { ascending: false }).order("id_historial", { ascending: false }).range(a, b))
      .then((r) => { const m = new Map<number, { precio: number; fecha: string }>(); for (const x of r.data ?? []) if (!m.has(x.id_producto)) m.set(x.id_producto, { precio: Number(x.precio_unitario), fecha: x.fecha_documento }); setListas(m); });
    if (can("productos.costos")) { cargarBajas(); cargarAlzas(); cargarCambios(); }
    cargarProveedores();
    if (can("productos.costos")) sb.from("precios").select("id_producto,costo_unitario").in("id_producto", IDS_ENVASES).then((r) => setEnvases(Object.fromEntries((r.data ?? []).map((x: { id_producto: number; costo_unitario: number | string | null }) => [x.id_producto, Number(x.costo_unitario) || 0]))));
    if (can("productos.costos")) sb.from("margenes_categoria").select("categoria,presentacion,margen").then((r) => setMargenes((r.data ?? []).map((m: { categoria: string; presentacion: string; margen: number | string }) => ({ ...m, margen: Number(m.margen) }))));
  }, [acc]); // eslint-disable-line react-hooks/exhaustive-deps

  async function cargarProveedores() {
    const [pv, al, ic, hc] = await Promise.all([
      sb.from("proveedores").select("id_proveedor,razon_social").order("razon_social"),
      traerTodo<Vinculo>((a, b) => sb.from("alias_producto_proveedor").select("id_producto,id_proveedor").order("id_alias").range(a, b)),
      traerTodo<{ id_producto: number | null; comprobantes_compra: { id_proveedor: number | null }[] }>((a, b) => sb.from("items_compra").select("id_producto,comprobantes_compra!inner(id_proveedor)").not("id_producto", "is", null).order("id_item").range(a, b)),
      traerTodo<Vinculo>((a, b) => sb.from("historial_costos_producto").select("id_producto,id_proveedor").not("id_proveedor", "is", null).order("id_historial").range(a, b)),
    ]);
    const m = new Map<number, Set<number>>();
    const sumar = (idp: number | null, idv: number | null) => { if (idp && idv) { if (!m.has(idp)) m.set(idp, new Set()); m.get(idp)!.add(idv); } };
    for (const x of al.data ?? []) sumar(x.id_producto, x.id_proveedor);
    // El cliente sin tipos declara el embebido como arreglo; en la respuesta llega un objeto (un comprobante por ítem).
    for (const x of ic.data ?? []) for (const c of [x.comprobantes_compra].flat()) sumar(x.id_producto, c?.id_proveedor ?? null);
    for (const x of hc.data ?? []) sumar(x.id_producto, x.id_proveedor);
    const usados = new Set([...m.values()].flatMap((v) => [...v]));
    setProveedores((pv.data ?? []).filter((x) => usados.has(x.id_proveedor)).map((x) => ({ id: x.id_proveedor, nombre: x.razon_social })));
    setProvDe(m);
  }

  // Productos con el mismo nombre, marca y presentación que otro (lib/duplicados.ts).
  const duplicados = useMemo(() => gruposDuplicados(items), [items]);
  // Precio a revisar: por debajo del costo con impuestos o más de 5% abajo del sugerido (p. ej. tras subir el costo).
  const aRevisar = (i: Form) => precioARevisar(margenes, i);
  const filtros = useMemo(() => FILTROS.map((x) => (x.k === "duplicados" ? { ...x, f: (i: Form) => duplicados.has(i.id_producto!) }
    : x.k === "revisar" ? { ...x, f: (i: Form) => precioARevisar(margenes, i) }
    : x.k === "lista" ? { ...x, f: (i: Form) => difiereDeLista(i.costo_unitario, listas.get(i.id_producto!)?.precio) }
    : x.k === "alza" ? { ...x, f: (i: Form) => alzas.has(i.id_producto!) }
    : x.k === "bajo" ? { ...x, f: (i: Form) => bajas.has(i.id_producto!) } : x)), [duplicados, margenes, listas, bajas, alzas]);
  const filtrados = useMemo(() => {
    const t = q.trim().toLowerCase();
    const f = filtros.find((x) => x.k === filtro)!.f;
    const r = items.filter((i) => f(i) && (!categoria || i.categoria === categoria) && (!prov || !!provDe.get(i.id_producto!)?.has(prov)) && (!t || [i.nombre, i.codigo_interno, i.categoria, i.marca].join(" ").toLowerCase().includes(t)));
    // Orden por compra sugerida (se elige desde el encabezado de la columna Comprar).
    if (ordenComprar !== "none") {
      const dir = ordenComprar === "desc" ? -1 : 1;
      return [...r].sort((a, b) => ((a.comprar ?? 0) - (b.comprar ?? 0)) * dir || a.nombre.localeCompare(b.nombre, "es"));
    }
    // Los de costo web más bajo que el real van siempre arriba de todo.
    return alzas.size ? [...r.filter((i) => alzas.has(i.id_producto!)), ...r.filter((i) => !alzas.has(i.id_producto!))] : r;
  }, [items, q, filtro, filtros, categoria, prov, provDe, alzas, ordenComprar]);
  const delProv = useMemo(() => (prov ? items.filter((i) => !!provDe.get(i.id_producto!)?.has(prov)) : items), [items, prov, provDe]);
  const cuenta = useMemo(() => Object.fromEntries(filtros.map((x) => [x.k, delProv.filter(x.f).length])), [delProv, filtros]);
  const paginas = Math.max(1, Math.ceil(filtrados.length / POR_PAGINA));
  const pag = Math.min(pagina, paginas - 1);
  const visiblesPag = filtrados.slice(pag * POR_PAGINA, (pag + 1) * POR_PAGINA);

  // Publicar = activo + visible en la tienda. Nunca se publica un producto sin precio.
  async function publicar(ids: number[], publicar: boolean) {
    if (!can("productos.publicar")) return setMsg("No tenés permiso para publicar u ocultar.");
    const validos = publicar ? ids.filter((id) => (items.find((i) => i.id_producto === id)?.precio_publico ?? 0) > 0) : ids;
    const omitidos = ids.length - validos.length;
    if (!validos.length) return setMsg("Ninguno tiene precio cargado: no se pueden publicar.");
    if (validos.length > 50 && !window.confirm(`¿${publicar ? "Publicar" : "Ocultar"} ${validos.length} productos en la tienda?`)) return;
    // En tandas de 200: con muchos ids juntos el pedido a la base supera el largo permitido.
    for (let i = 0; i < validos.length; i += 200) {
      const r = await sb.from("productos")
        .update({ ...(publicar ? { estado: "ACTIVO", visible_web: true } : { visible_web: false }), ...sello() })
        .in("id_producto", validos.slice(i, i + 200));
      if (r.error) return setMsg(`Se detuvo en ${i} de ${validos.length}: ${r.error.message}`);
    }
    setSel(new Set());
    setMsg(`${publicar ? "Publicados" : "Ocultados"}: ${validos.length}.` + (omitidos ? ` Omitidos por no tener precio: ${omitidos}.` : ""));
    cargar();
  }
  // Aplica el precio sugerido (y la reventa de la categoría) a los seleccionados; queda en historial_precios.
  async function aplicarSugerido(ids: number[]) {
    const lista = ids.map((id) => items.find((i) => i.id_producto === id)!).filter(Boolean)
      .map((p) => ({ p, pub: precioSugerido(margenes, p) })).filter((x) => x.pub != null && x.pub !== x.p.precio_publico);
    if (!lista.length) return setMsg("Ninguno de los seleccionados tiene un precio sugerido distinto del actual.");
    if (!window.confirm(`¿Aplicar el precio sugerido a ${lista.length} productos?`)) return;
    const { data: { user } } = await sb.auth.getUser();
    let hechos = 0;
    for (const { p, pub } of lista) {
      const base = costoConImpuestos(p.costo_unitario, p), rev = precioReventa(pub!, pctReventa(p.categoria));
      const r = await sb.from("precios").update({
        precio_publico: pub, precio_reventa: rev, margen_publico: Math.round(margenDe(pub!, base) * 100) / 100,
        margen_reventa: Math.round(margenDe(rev, base) * 100) / 100, fecha_actualizacion: new Date().toISOString(),
      }).eq("id_producto", p.id_producto!);
      if (r.error) { setMsg(`Se detuvo en ${p.nombre}: ${r.error.message}`); break; }
      await sb.from("historial_precios").insert({
        id_producto: p.id_producto!, precio_anterior: p.precio_publico || null, precio_nuevo: pub!,
        tipo_cambio: pub! < p.precio_publico ? "DESCUENTO" : "AUMENTO_GENERAL",
        porcentaje_cambio: p.precio_publico > 0 ? Math.round((pub! / p.precio_publico - 1) * 10000) / 100 : null,
        margen_nuevo: Math.round(margenDe(pub!, base) * 100) / 100, usuario_responsable: (user?.email ?? "panel").slice(0, 100),
        documento_ref: "Precio sugerido", motivo: "Panel de productos: precio a revisar",
      });
      hechos++;
    }
    setSel(new Set()); if (hechos === lista.length) setMsg(`Precio sugerido aplicado a ${hechos} productos.`); cargar();
  }
  async function cargarAlzas() {
    const r = await traerTodo((a, b) => sb.from("v_costos_subieron").select("*").order("id_producto").range(a, b));
    const m = new Map<number, Baja>();
    for (const x of r.data ?? []) if (!esDiferenciaIVA(Number(x.costo), Number(x.costo_actual))) m.set(x.id_producto!, {
      fuente: x.fuente ?? "", documento: x.documento, proveedor: x.proveedor, fecha: x.fecha ?? "",
      costo: Number(x.costo), variacion_pct: Number(x.variacion_pct),
    });
    setAlzas(m);
  }
  // Últimas modificaciones de costo: cambios aplicados (historial_costos) y decisiones (costos_baja_decision).
  async function cargarCambios() {
    const [h, d] = await Promise.all([
      sb.from("historial_costos").select("id_producto,costo_anterior,costo_nuevo,origen_cambio,usuario_responsable,fecha_registro").order("fecha_registro", { ascending: false }).limit(30),
      sb.from("costos_baja_decision").select("id_producto,decision,costo_fuente,costo_actual,usuario,fecha,nota").neq("decision", "APLICADA").order("fecha", { ascending: false }).limit(30),
    ]);
    const L = (n: unknown) => "$" + Number(n).toLocaleString("es-AR");
    const todos = [
      ...(h.data ?? []).map((x: Record<string, unknown>) => ({ fecha: x.fecha_registro as string, id_producto: x.id_producto as number, usuario: String(x.usuario_responsable ?? ""), texto: `Costo ${L(x.costo_anterior)} → ${L(x.costo_nuevo)} (${x.origen_cambio ?? "cambio"})` })),
      ...(d.data ?? []).map((x: Record<string, unknown>) => ({ fecha: x.fecha as string, id_producto: x.id_producto as number, usuario: String(x.usuario ?? ""), texto: `${({ OFERTA: "Oferta", MANTENER: "Se mantuvo el costo", ERROR: "Marcado como error" } as Record<string, string>)[String(x.decision)] ?? String(x.decision)} (${L(x.costo_actual)} vs ${L(x.costo_fuente)})${x.nota ? " · " + String(x.nota) : ""}` })),
    ].sort((a, b) => b.fecha.localeCompare(a.fecha)).slice(0, 30);
    setCambios(todos);
  }
  async function decidirAlza(p: Form, decision: DecisionBaja | "AJUSTAR") {
    const b = alzas.get(p.id_producto!);
    if (!b) return;
    const usuario = (yo || "panel").slice(0, 100);
    let nota: string | null = null;
    if (decision === "ERROR") { nota = window.prompt("¿Qué está mal? (opcional)"); if (nota === null) return; }
    if (decision === "AJUSTAR") {
      const base = costoConImpuestos(b.costo, p);
      const margenP = p.margen_publico > 0 ? p.margen_publico : null;
      const pub = margenP != null ? precioPublico(base, margenP) : p.precio_publico;
      const rev = p.precio_reventa > 0 ? precioReventa(pub, pctReventa(p.categoria)) : p.precio_reventa;
      if (!window.confirm(`${p.nombre}\nCosto: $${p.costo_unitario.toLocaleString("es-AR")} → $${b.costo.toLocaleString("es-AR")}\nPrecio público: $${p.precio_publico.toLocaleString("es-AR")} → $${pub.toLocaleString("es-AR")}\n¿Aplicar?`)) return;
      // El costo se escribe por la vía única (costo base → Total Y en el servidor); después se fija el precio confirmado en el diálogo.
      const rc = await aplicarCostoBase(p.id_producto!, b.costo, p);
      if (!rc.ok) return setMsg(`No se pudo ajustar: ${rc.error}`);
      const r = await sb.from("precios").update({
        precio_publico: pub, precio_reventa: rev, fecha_actualizacion: new Date().toISOString(),
        ...(pub > 0 ? { margen_publico: Math.round(margenDe(pub, base) * 100) / 100 } : {}),
        ...(rev > 0 ? { margen_reventa: Math.round(margenDe(rev, base) * 100) / 100 } : {}),
      }).eq("id_producto", p.id_producto!);
      if (r.error) return setMsg(`No se pudo ajustar: ${r.error.message}`);
      await sb.from("historial_costos").insert({
        id_producto: p.id_producto!, costo_anterior: p.costo_unitario, costo_nuevo: b.costo,
        origen_cambio: `ALZA ${b.fuente === "lista" ? "LISTA" : "COMPRA"} ${b.documento ?? ""}`.trim().slice(0, 50), usuario_responsable: usuario,
      });
    }
    const d = await sb.from("costos_baja_decision").insert({
      id_producto: p.id_producto!, fuente: b.fuente, documento: b.documento, fecha_fuente: b.fecha,
      costo_fuente: b.costo, costo_actual: p.costo_unitario, decision: decision === "AJUSTAR" ? "APLICADA" : decision, nota: nota?.trim() || null, usuario,
    });
    if (d.error) return setMsg(`No se guardó la decisión: ${d.error.message}`);
    setMsg({ AJUSTAR: "Costo y precio ajustados", MANTENER: "Se mantiene el costo", ERROR: "Marcado como error", APLICADA: "", OFERTA: "" }[decision] + `: ${p.nombre}.`);
    cargarAlzas(); cargarCambios(); if (decision === "AJUSTAR") cargar();
  }
  async function cargarBajas() {
    const r = await traerTodo((a, b) => sb.from("v_costos_bajaron").select("*").order("id_producto").range(a, b));
    const m = new Map<number, Baja>();
    for (const x of r.data ?? []) if (!esDiferenciaIVA(Number(x.costo), Number(x.costo_actual))) m.set(x.id_producto!, {
      fuente: x.fuente ?? "", documento: x.documento, proveedor: x.proveedor, fecha: x.fecha ?? "",
      costo: Number(x.costo), variacion_pct: Number(x.variacion_pct),
    });
    setBajas(m);
  }
  // Baja de costo: APLICADA cambia el costo (el precio queda; si conviene, "Aplicar precio sugerido"); OFERTA lleva a
  // Ofertas con el producto elegido; MANTENER y ERROR dejan el costo. Todas quedan en costos_baja_decision.
  async function decidirBaja(p: Form, decision: DecisionBaja) {
    const b = bajas.get(p.id_producto!);
    if (!b) return;
    let nota: string | null = null;
    if (decision === "APLICADA" && !window.confirm(`¿Bajar el costo de ${p.nombre} de $${p.costo_unitario.toLocaleString("es-AR")} a $${b.costo.toLocaleString("es-AR")}?`)) return;
    if (decision === "ERROR") { nota = window.prompt("¿Qué está mal? (opcional)") ; if (nota === null) return; }
    const usuario = (yo || "panel").slice(0, 100);
    if (decision === "APLICADA") {
      const base = costoConImpuestos(b.costo, p);
      // El costo se escribe por la vía única (costo base → Total Y en el servidor). El precio público no cambia: solo se recalculan los márgenes.
      const rc = await aplicarCostoBase(p.id_producto!, b.costo, p);
      if (!rc.ok) return setMsg(`No se pudo bajar el costo: ${rc.error}`);
      const r = await sb.from("precios").update({
        precio_publico: p.precio_publico, precio_reventa: p.precio_reventa, fecha_actualizacion: new Date().toISOString(),
        ...(p.precio_publico > 0 ? { margen_publico: Math.round(margenDe(p.precio_publico, base) * 100) / 100 } : {}),
        ...(p.precio_reventa > 0 ? { margen_reventa: Math.round(margenDe(p.precio_reventa, base) * 100) / 100 } : {}),
      }).eq("id_producto", p.id_producto!);
      if (r.error) return setMsg(`No se pudo bajar el costo: ${r.error.message}`);
      await sb.from("historial_costos").insert({
        id_producto: p.id_producto!, costo_anterior: p.costo_unitario, costo_nuevo: b.costo,
        origen_cambio: `BAJA ${b.fuente === "lista" ? "LISTA" : "COMPRA"} ${b.documento ?? ""}`.trim().slice(0, 50), usuario_responsable: usuario,
      });
    }
    const d = await sb.from("costos_baja_decision").insert({
      id_producto: p.id_producto!, fuente: b.fuente, documento: b.documento, fecha_fuente: b.fecha,
      costo_fuente: b.costo, costo_actual: p.costo_unitario, decision, nota: nota?.trim() || null, usuario,
    });
    if (d.error) return setMsg(`No se guardó la decisión: ${d.error.message}`);
    if (decision === "OFERTA") return router.push(`/panel/ofertas?producto=${p.id_producto}`);
    setMsg({ APLICADA: "Costo bajado", MANTENER: "Se mantiene el costo", ERROR: "Marcado como error", OFERTA: "" }[decision] + `: ${p.nombre}.`);
    cargarBajas(); cargarCambios(); if (decision === "APLICADA") cargar();
  }
  const alternarSel = (id: number) => setSel((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const todosPag = visiblesPag.length > 0 && visiblesPag.every((p) => sel.has(p.id_producto!));

  async function guardar(siguiente = false) {
    if (!form?.id_producto) return;
    if (!form.nombre || !form.codigo_interno || !form.categoria)
      return setMsg("Faltan código, nombre o categoría.");
    const f = form;
    // Solo se envían los campos que este usuario tiene permitidos (la base también lo vuelve a comprobar).
    const prod: Record<string, unknown> = sello();
    if (can("productos.datos")) Object.assign(prod, {
      codigo_interno: f.codigo_interno, nombre: f.nombre, categoria: f.categoria,
      marca: f.marca || null, descripcion: f.descripcion || null, tiene_iva: f.tiene_iva, iva_pct: f.tiene_iva ? 21 : 0,
      es_fraccion: f.es_fraccion, tipo_fraccion: f.tipo_fraccion || null, cantidad_fraccion: f.cantidad_fraccion || null,
    });
    if (can("productos.imagen")) prod.imagen_url = f.imagen_url || null;
    if (can("productos.stock")) prod.stock_minimo = f.stock_minimo;
    // Al cargar el costo real, el precio deja de ser "de referencia".
    if (can("productos.costos") && f.costo_unitario > 0) prod.precio_referencia = false;
    if (can("productos.costos")) Object.assign(prod, { percepcion_pct: f.percepcion_pct, retencion_pct: f.retencion_pct, descuento_pct: f.descuento_pct, costo_base: f.costo_unitario > 0 ? f.costo_unitario : null });
    // Un producto sin precio no se puede mostrar en la tienda (después falla al venderse): igual que el publicado masivo.
    if (can("productos.publicar") && f.visible_web && !(Number(f.precio_publico) > 0))
      return setMsg("Cargá el precio público antes de dejarlo visible en la tienda.");
    if (can("productos.publicar")) { prod.estado = f.estado; prod.visible_web = f.visible_web; }
    const id = f.id_producto;
    const r = await sb.from("productos").update(prod).eq("id_producto", id);
    if (r.error) return setMsg(r.error.message);
    // Margen guardado sobre el costo con impuestos (la misma base con que se calcula el precio).
    const margen = (v: number) => margenDe(v, costoConImpuestos(f.costo_unitario, f));
    if (can("productos.costos")) {
      const precio: Record<string, unknown> = {
        // costo_unitario = Total Y calculado con la fórmula única desde el costo base del formulario (que también se guarda en productos).
        id_producto: id, costo_unitario: totalYAlta({ costo_base: f.costo_unitario, descuento_pct: f.descuento_pct, iva_pct: f.iva_pct, tiene_iva: f.tiene_iva, percepcion_pct: f.percepcion_pct, retencion_pct: f.retencion_pct }, f.costo_unitario),
        margen_publico: margen(f.precio_publico), margen_reventa: margen(f.precio_reventa),
        fecha_actualizacion: new Date().toISOString(),
      };
      if (can("productos.precios")) { precio.precio_publico = f.precio_publico; precio.precio_reventa = f.precio_reventa; }
      const ex = await sb.from("precios").select("id_precio").eq("id_producto", id).limit(1);
      const r2 = ex.data?.length
        ? await sb.from("precios").update(precio).eq("id_producto", id)
        : await sb.from("precios").insert(precio);
      if (r2.error) return setMsg(r2.error.message);
      // Mismo registro que la celda de costo: queda en el historial cuando el costo cambia desde el formulario.
      const costoAntes = items.find((x) => x.id_producto === id)?.costo_unitario ?? f.costo_unitario;
      if (f.costo_unitario !== costoAntes) await sb.from("historial_costos").insert({
        id_producto: id, costo_anterior: costoAntes, costo_nuevo: f.costo_unitario, origen_cambio: "MANUAL PANEL", usuario_responsable: (yo || "panel").slice(0, 100),
      });
      // El formulario guardó el costo (y la cantidad) de este producto: los hijos y las recetas que dependen de él se recalculan solos
      // (costo base y Total Y); los precios cargados no se tocan.
      if (id) await propagarDependientes(id);
    } else if (can("productos.precios")) {
      // Edita precios sin ver costos: pasa por una función que no expone la tabla de costos.
      const r2 = await sb.rpc("fijar_precios", { p_id_producto: id, p_publico: f.precio_publico, p_reventa: f.precio_reventa });
      if (r2.error) return setMsg(r2.error.message);
    }
    // Presentaciones x1/x3/x5 tildadas y todavía no existentes: cada una se crea como producto hijo (API modo fracción).
    const hijas: string[] = [];
    if (f.cantidad_fraccion && f.cantidad_fraccion > 0 && !f.id_producto_padre && can("productos.datos")) {
      const nuevas = opcionesPresentacion(f.categoria, f.cantidad_fraccion).filter((n) => presSel.includes(n) && !items.some((i) => i.id_producto_padre === id && i.cantidad_fraccion === n));
      for (const n of nuevas) {
        const pr = presentacionFraccion(margenes, { costoBolsa: costoBolsaLimpio(f), contenidoBolsa: f.cantidad_fraccion, n, categoria: f.categoria, tipo: f.tipo_fraccion || null, impuestos: f, envases });
        const res = await fetch("/api/stock/nuevo", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ fraccion: { nombre: nombreHijo(f.nombre, f.categoria, n, f.tipo_fraccion), cantidad: n, costo: pr.costo, precioPublico: pr.precio, precioReventa: pr.reventa }, id_producto_padre: id }),
        });
        if (!res.ok) hijas.push(`x${n}: ${(await res.json().catch(() => ({}))).error ?? res.status}`);
      }
    }
    setPresSel([]);
    // "Guardar y siguiente": pasa al producto que sigue en la lista filtrada, para corregir de corrido.
    const prox = siguiente ? filtrados[filtrados.findIndex((x) => x.id_producto === id) + 1] : undefined;
    setAux(AUX0); setForm(prox ?? null);
    setMsg(hijas.length ? `Guardado. No se crearon: ${hijas.join("; ")}` : prox ? "Guardado. Siguiente producto." : "Guardado.");
    cargar();
  }

  // Borra físicamente un duplicado; conserva el gemelo con más stock (o el más antiguo). La API lo bloquea si tiene
  // historial de stock u otras referencias, y pasa sus ítems de compra al que queda.
  async function eliminarDuplicado(p: Form) {
    const otros = (duplicados.get(p.id_producto!) ?? []).map((id) => items.find((x) => x.id_producto === id)!).filter(Boolean)
      .sort((a, b) => b.stock_actual - a.stock_actual || a.id_producto! - b.id_producto!);
    const k = otros[0];
    if (!k) return;
    const $ = (n: number) => (n > 0 ? "$" + n.toLocaleString("es-AR") : "sin precio");
    if (!window.confirm(`¿Borrar definitivamente "${p.nombre}"?

Se borra: código ${p.codigo_interno} · ${$(p.precio_publico)} · stock ${p.stock_actual}
Se conserva: código ${k.codigo_interno} · ${$(k.precio_publico)} · stock ${k.stock_actual}

Sus compras pasan al que se conserva. No se puede deshacer.`)) return;
    const r = await fetch("/api/admin/productos/eliminar-duplicado", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id_producto: p.id_producto, id_conservar: k.id_producto }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return setMsg(j.error ?? `Error ${r.status}`);
    setMsg(`Duplicado borrado (${p.codigo_interno}). ${j.items_reasignados} ítems de compra pasados a ${k.codigo_interno}.`);
    cargar();
  }

  // Borrado físico (solo administrador): la API lo bloquea si tiene stock, compras, ventas u otras referencias.
  async function borrar(p: Form) {
    if (!window.confirm(`¿Borrar definitivamente "${p.nombre}" (código ${p.codigo_interno})?

Solo se puede si no tiene stock, compras, ventas ni otros registros; si los tiene, desactivalo. No se puede deshacer.`)) return;
    const r = await fetch("/api/admin/productos/eliminar", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id_producto: p.id_producto }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return setMsg(j.error ?? `Error ${r.status}`);
    setMsg(`Producto borrado: ${p.nombre}.`);
    cargar();
  }

  // Conteo real: deja el stock en lo contado y registra la diferencia (movimientos_stock, origen CONTEO_REAL).
  async function contar(p: Form, v: string) {
    const n = Number(v.replace(",", "."));
    if (v.trim() === "" || n === p.stock_actual) return;
    if (!Number.isFinite(n) || n < 0) return setMsg(`${p.nombre}: la cantidad contada no puede ser negativa.`);
    const nota = ("Conteo panel" + (prov ? " · " + (proveedores.find((x) => x.id === prov)?.nombre ?? "") : "")).slice(0, 100);
    const r = await sb.rpc("confirmar_stock_real", { p_id_producto: p.id_producto!, p_cantidad: n, p_nota: nota });
    if (r.error) return setMsg(`${p.nombre}: ${r.error.message}`);
    setItems((xs) => xs.map((x) => (x.id_producto === p.id_producto ? { ...x, stock_actual: n } : x)));
    setMsg(`Stock de ${p.nombre}: ${p.stock_actual} → ${n}.`);
  }
  // Costo neto: el precio queda igual (se recalculan los márgenes); si conviene, "Aplicar precio sugerido".
  async function cambiarCosto(p: Form, v: string) {
    const c = Number(v.replace(",", "."));
    if (v.trim() === "" || c === p.costo_unitario) return;
    if (!Number.isFinite(c) || c < 0) return setMsg(`${p.nombre}: costo inválido.`);
    // Una sola vía: se escribe el costo BASE y el servidor calcula el Total Y, recalcula precios y propaga a hijos y recetas.
    const r = await aplicarCostoBase(p.id_producto!, c, p);
    if (!r.ok) return setMsg(`${p.nombre}: ${r.error}`);
    const precio = { costo_unitario: c, precio_publico: r.publico ?? p.precio_publico, precio_reventa: r.reventa ?? p.precio_reventa };
    await sb.from("historial_costos").insert({
      id_producto: p.id_producto!, costo_anterior: p.costo_unitario, costo_nuevo: c, origen_cambio: "MANUAL PANEL", usuario_responsable: (yo || "panel").slice(0, 100),
    });
    if (c > 0 && p.precio_referencia) await sb.from("productos").update({ precio_referencia: false, ...sello() }).eq("id_producto", p.id_producto!);
    setItems((xs) => xs.map((x) => (x.id_producto === p.id_producto ? { ...x, ...precio, precio_referencia: c > 0 ? false : x.precio_referencia } : x)));
    setMsg(`Costo de ${p.nombre}: ${p.costo_unitario.toLocaleString("es-AR")} → ${c.toLocaleString("es-AR")}.`);
  }

  async function actualizarCostoRapido(p: Form, campo: string, valor: number | boolean | string) {
    // Permisos por campo: cada columna de la grilla guarda con su permiso correspondiente.
  const permisosCampo: Record<string, string> = {
    nombre: "productos.datos", codigo_ean: "productos.datos",
    precio_publico: "productos.precios", precio_reventa: "productos.precios",
    seccion: "productos.datos", descripcion: "productos.datos",
    stock_minimo: "productos.stock", visible_web: "productos.publicar",
    costo_unitario: "productos.costos", tiene_iva: "productos.costos",
    percepcion_pct: "productos.costos", retencion_pct: "productos.costos",
    descuento_pct: "productos.costos", es_insumo: "productos.costos",
  };
  if (!can(permisosCampo[campo] ?? "productos.costos")) return;
    const id = p.id_producto!;
    const updatesProd: Record<string, unknown> = { ...sello() };
    // precios no tiene usuario_actualizacion (solo productos): el update de precios lleva solo la fecha.
    const updatesPrec: Record<string, unknown> = { fecha_actualizacion: new Date().toISOString() };

    // Costo, IVA, percepciones y descuento: UNA sola vía. Se manda el costo BASE con las condiciones nuevas y el servidor guarda todo
    // (costo base, descuento, IVA, percepciones), calcula el Total Y y recalcula precios, hijos y recetas. Nunca se escribe costo_unitario acá.
    if (["costo_unitario", "tiene_iva", "percepcion_pct", "retencion_pct", "descuento_pct"].includes(campo)) {
      const cond = { descuento_pct: p.descuento_pct, iva_pct: p.iva_pct, tiene_iva: p.tiene_iva, percepcion_pct: p.percepcion_pct, retencion_pct: p.retencion_pct };
      let X = p.costo_unitario;
      if (campo === "costo_unitario") X = Number(valor);
      else if (campo === "tiene_iva") { cond.tiene_iva = Boolean(valor); cond.iva_pct = valor ? 21 : 0; }
      else if (campo === "percepcion_pct") cond.percepcion_pct = Number(valor);
      else if (campo === "retencion_pct") cond.retencion_pct = Number(valor);
      else { // el descuento NO cambia el costo base (limpio): solo cambia el Total Y
        const pct = Number(valor);
        if (!Number.isFinite(pct) || pct < 0 || pct > 100) return setMsg(`${p.nombre}: el descuento tiene que estar entre 0 y 100 %.`);
        cond.descuento_pct = pct;
      }
      if (!Number.isFinite(X) || X < 0) return setMsg(`${p.nombre}: costo inválido.`);
      const r = await aplicarCostoBase(id, X, cond);
      if (!r.ok) return setMsg(`Error actualizando costo de ${p.nombre}: ${r.error}`);
      if (campo === "costo_unitario" && X !== p.costo_unitario) await sb.from("historial_costos").insert({
        id_producto: id, costo_anterior: p.costo_unitario, costo_nuevo: X, origen_cambio: "MANUAL PANEL", usuario_responsable: (yo || "panel").slice(0, 100),
      });
      cargar();
      return;
    }
    if (campo === "precio_publico") updatesPrec.precio_publico = Number(valor);
    else if (campo === "precio_reventa") updatesPrec.precio_reventa = Number(valor);
    else if (campo === "es_insumo") updatesProd.es_insumo = Boolean(valor);
    else if (campo === "nombre") updatesProd.nombre = String(valor).trim();
    else if (campo === "codigo_ean") updatesProd.codigo_ean = String(valor).trim() || null;
    else if (campo === "seccion") updatesProd.seccion = String(valor);
    else if (campo === "descripcion") updatesProd.descripcion = String(valor);
    else if (campo === "stock_minimo") updatesProd.stock_minimo = Number(valor) || 0;
    else if (campo === "visible_web") updatesProd.visible_web = Boolean(valor);
    else return;

    try {
      if (Object.keys(updatesProd).length > 1) await sb.from("productos").update(updatesProd).eq("id_producto", id);
      if (Object.keys(updatesPrec).length > 1) {
        const rPrec = await sb.from("precios").update(updatesPrec).eq("id_producto", id);
        if (rPrec.error) return setMsg(`Error actualizando costo de ${p.nombre}: ${rPrec.error.message}`);
      }
      cargar();
    } catch (e) {
      setMsg(`Error actualizando ${p.nombre}: ${mensajeError(e)}`);
    }
  }

  // Foto desde la grilla: mismo campo que el formulario (productos.imagen_url), sin tocar costos.
  async function guardarImagenGrilla(p: Form, raw: string) {
    if (!can("productos.imagen")) return;
    const url = raw.trim();
    if (url === (p.imagen_url ?? "")) return;
    if (url && !/^https?:\/\//i.test(url)) return setMsg(`${p.nombre}: la foto tiene que ser una URL http(s).`);
    const r = await sb.from("productos").update({ imagen_url: url || null, ...sello() }).eq("id_producto", p.id_producto!);
    if (r.error) return setMsg(`Error con la foto de ${p.nombre}: ${r.error.message}`);
    setItems((xs) => xs.map((x) => (x.id_producto === p.id_producto ? { ...x, imagen_url: url } : x)));
  }

  // Cant. = cantidad_fraccion del producto padre. Solo toca productos (no el bulto de las presentaciones hijas).
  async function actualizarCantidadFraccion(p: Form, raw: string) {
    if (!can("productos.datos")) return;
    const valor = raw.trim() === "" ? null : Number(raw);
    if (valor !== null && (!Number.isFinite(valor) || valor <= 0)) {
      setMsg("La cantidad de fraccionamiento debe ser mayor a 0, o quedar vacía.");
      cargar();
      return;
    }
    if (valor === (p.cantidad_fraccion ?? null)) return;
    try {
      const { error } = await sb.from("productos").update({ cantidad_fraccion: valor, ...sello() }).eq("id_producto", p.id_producto!);
      if (error) throw error;
      // Cambió el contenido del padre (o la cantidad de un hijo): se recalcula el costo de sus hijos sin tocar los precios cargados.
      if (can("productos.costos")) await propagarDependientes(p.id_producto!);
      cargar();
    } catch (e) {
      setMsg(`Error actualizando ${p.nombre}: ${mensajeError(e)}`);
    }
  }

  // Categoría editable en la grilla. Solo toca productos; el precio sugerido no se recalcula solo.
  async function actualizarCategoria(p: Form, categoria: string) {
    if (!can("productos.datos") || categoria === (p.categoria ?? "")) return;
    try {
      const { error } = await sb.from("productos").update({ categoria, ...sello() }).eq("id_producto", p.id_producto!);
      if (error) throw error;
      cargar();
    } catch (e) {
      setMsg(`Error actualizando ${p.nombre}: ${mensajeError(e)}`);
    }
  }

  async function cambiarStockRapido(p: Form, delta: number) {
    if (!can("productos.stock")) return;
    const nuevoStock = p.stock_actual + delta;
    if (nuevoStock < 0) return setMsg(`El stock de ${p.nombre} no puede ser negativo.`);
    const { error } = await sb.from("productos").update({ stock_actual: nuevoStock, ...sello() }).eq("id_producto", p.id_producto!);
    if (error) return setMsg(error.message);
    setItems((xs) => xs.map((x) => (x.id_producto === p.id_producto ? { ...x, stock_actual: nuevoStock } : x)));
  }

  async function alternarEstado(p: Form) {
    if (!can("productos.publicar")) return setMsg("No tenés permiso para activar o desactivar.");
    // No se borra: el producto puede tener ventas/compras asociadas. Se desactiva.
    const estado = p.estado === "ACTIVO" ? "INACTIVO" : "ACTIVO";
    const r = await sb.from("productos").update({ estado, visible_web: estado === "ACTIVO" ? p.visible_web : false, ...sello() })
      .eq("id_producto", p.id_producto!);
    if (r.error) return setMsg(r.error.message);
    cargar();
  }

  // Reglas de margen y precio compartidas con el importador de listas (lib/reglas-precios.ts).
  const sugerido = (f: Form) => margenSugerido(margenes, f);
  const calc = precioPublico;
  const AUX0 = { conDesc: false, lista: 0, desc: 0, pct: PCT_REVENTA, verMargen: false, verReventa: false };
  const [aux, setAux] = useState(AUX0);
  // Presentaciones x1/x3/x5 tildadas en el modal (se crean como hijas al guardar); se limpian al cambiar de producto.
  const [presSel, setPresSel] = useState<number[]>([]);
  useEffect(() => { setPresSel([]); }, [form?.id_producto]);
  const abierto = form !== null;
  // Reventa: 87% del público en ARTÍCULOS y 93% en el resto (como la planilla Prod).
  useEffect(() => { setAux(abierto ? { ...AUX0, pct: pctReventa(form?.categoria) } : AUX0); }, [abierto]); // eslint-disable-line react-hooks/exhaustive-deps
  // Recalcula todo en cadena: costo neto (con descuento del proveedor) → margen sugerido → público sobre el costo
  // con IVA + percepción + retención → reventa.
  const recalc = (n: Form, a = aux): Form => {
    // Descuento fuera de 0–100 % no se aplica: daría costo negativo.
    if (a.conDesc && a.desc >= 0 && a.desc <= 100) { n.costo_unitario = costoConDescuento(a.lista, a.desc); n.descuento_pct = a.desc; }
    if (n.margen_publico <= 0) { const m = sugerido(n); if (m != null) n.margen_publico = m; }
    if (n.costo_unitario > 0 && n.margen_publico > 0) n.precio_publico = calc(costoConImpuestos(n.costo_unitario, n), n.margen_publico);
    n.precio_reventa = precioReventa(n.precio_publico, a.pct);
    return n;
  };
  const cambiaAux = (patch: Partial<typeof AUX0>) => {
    const a = { ...aux, ...patch }; setAux(a);
    setForm((f) => (f ? recalc({ ...f }, a) : f));
  };
  const set = (k: keyof Form, v: string | number | boolean | null) => setForm((f) => {
    if (!f) return f;
    const n = { ...f, [k]: v };
    if (k === "categoria" || k === "es_fraccion" || k === "tipo_fraccion") {
      const m = sugerido(n);
      if (m != null) n.margen_publico = m;
      if (k !== "categoria") return recalc(n);
      const a = { ...aux, pct: pctReventa(String(v)) };
      setAux(a);
      return recalc(n, a);
    }
    if (k === "tiene_iva") return recalc(n);
    return n;
  });
  const numCalc = (k: "costo_unitario" | "margen_publico" | "percepcion_pct" | "retencion_pct") => (e: { target: { value: string } }) => {
    const v = Number(e.target.value);
    setForm((f) => (f ? recalc({ ...f, [k]: v }) : f));
  };
  // Percepción y retención como casilleros: al tildar se propone 3% y 4% (los de la planilla) y se puede cambiar.
  const alternarImpuesto = (k: "percepcion_pct" | "retencion_pct", on: boolean) =>
    setForm((f) => (f ? recalc({ ...f, [k]: on ? (k === "percepcion_pct" ? 3 : 4) : 0 }) : f));
  const precioManual = (e: { target: { value: string } }) => {
    const v = Number(e.target.value);
    setForm((f) => (f ? { ...f, precio_publico: v, precio_reventa: precioReventa(v, aux.pct) } : f));
  };
  const num = (k: keyof Form) => (e: { target: { value: string } }) => set(k, Number(e.target.value));

  // Filtros que se muestran según permisos (los de costo solo con productos.costos; duplicados solo administrador).
  const filtrosVisibles = filtros.filter((x) => (!["sincosto", "revisar", "lista", "bajo", "alza"].includes(x.k) || can("productos.costos")) && (x.k !== "duplicados" || acc?.rol === "administrador"));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold">Producto venta</h1>
        <input className={input + " max-w-xs"} placeholder="Buscar nombre, código, marca…"
          value={q} onChange={(e) => { setQ(e.target.value); setPagina(0); }} />
        {acc && acc.rol !== "cliente" && (
          <button className={btn} onClick={() => router.push("/panel/saphirus-stock")} title="Subir el catálogo de Saphirus/Walker para aprobación">
            Saphirus/Walker
          </button>
        )}
        {proveedores.length > 0 && (
          <select className={input + " max-w-xs"} aria-label="Proveedor" value={prov} onChange={(e) => { setProv(Number(e.target.value)); setPagina(0); setSel(new Set()); }}>
            <option value={0}>Todos los proveedores</option>
            {proveedores.map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}
          </select>
        )}
        {(can("ingreso") || can("productos.costos")) && (
          <button className={btn + (rapido ? " !border-accent !bg-accent !text-accent-fg" : "")} onClick={() => setRapido(!rapido)}
            title="Stock y costo editables en la tabla: escribí y pasá al siguiente con Tab o Enter">
            {rapido ? "Terminar conteo" : "Conteo / costos rápido"}
          </button>
        )}
        {can("productos.datos") && <button className={btn} onClick={() => setNuevo(true)}>+ Nuevo producto</button>}
        {/* Ly: Etiquetas, Catálogo y Ofertas van en Ventas, no acá. */}
        {msg && <span className="text-sm text-muted">{msg}</span>}
      </div>

      {can("productos.costos") && (
        <div className="rounded-lg border border-line">
          <button className="flex w-full items-center justify-between p-3 text-left text-sm font-medium" onClick={() => setVerCambios((v) => !v)}>
            <span>Últimas modificaciones de costo ({cambios.length})</span><span>{verCambios ? "▲" : "▼"}</span>
          </button>
          {verCambios && (
            <ul className="max-h-80 divide-y divide-line overflow-auto border-t border-line text-sm">
              {cambios.length === 0 && <li className="p-3 text-muted">Todavía no hay modificaciones.</li>}
              {cambios.map((c, k) => (
                <li key={k} className="p-3">
                  <b>{items.find((i) => i.id_producto === c.id_producto)?.nombre ?? `Producto ${c.id_producto}`}</b>
                  <span className="block">{c.texto}</span>
                  <span className="block text-xs text-muted">{new Date(c.fecha.endsWith("Z") || c.fecha.includes("+") ? c.fecha : c.fecha + "Z").toLocaleString("es-AR", { dateStyle: "short", timeStyle: "short" })} · {c.usuario}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-end gap-2">
        <label className="text-xs text-muted">Categoría
          <select className={selectCls + " ml-1"} value={categoria} onChange={(e) => { setCategoria(e.target.value); setPagina(0); setSel(new Set()); }}>
            <option value="">Todas</option>
            {CATEGORIAS.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>
        {/* La vista Costos es solo del administrador: el vendedor no ve ni el selector. */}
        {esAdmin && (
          <label className="text-xs text-muted">Uso
            <select className={selectCls + " ml-1"} value={uso} onChange={(e) => { setUso(e.target.value as "ctos" | "vtas"); setPagina(0); }} title="Ventas: vista simplificada para el uso común. Costos: grilla completa de administración.">
              <option value="ctos">Costos (admin)</option>
              <option value="vtas">Ventas (uso común)</option>
            </select>
          </label>
        )}
        <label className="text-xs text-muted">Filtro
          <select className={selectCls + " ml-1" + (filtro === "alza" ? " !border-neutral-500 font-semibold text-neutral-600" : "")} value={filtro}
            onChange={(e) => { setFiltro(e.target.value as Filtro); setPagina(0); setSel(new Set()); }}>
            {filtrosVisibles.map((x) => <option key={x.k} value={x.k}>{x.t} ({cuenta[x.k] ?? 0})</option>)}
          </select>
        </label>
        <label className="text-xs text-muted">Cobertura (días)
          <input
            type="number" min={1} max={365} value={cobertura}
            onChange={(e) => setCobertura(e.target.value)}
            onBlur={() => guardarCobertura()}
            className="ml-1 w-16 rounded-md border border-line bg-panel px-2 py-1.5 text-sm"
            title="Días de venta que querés cubrir con la compra sugerida"
          />
        </label>
        {filtro === "comprar" && filtrados.some((p) => (p.comprar ?? 0) > 0) && (
          <button className={btn} onClick={crearPropuestas}>Crear propuestas ({filtrados.filter((p) => (p.comprar ?? 0) > 0).length})</button>
        )}
        {filtrados.length > POR_PAGINA && (
          <button className={btn} onClick={() => setSel(new Set(filtrados.map((p) => p.id_producto!)))}>
            Seleccionar los {filtrados.length} del filtro
          </button>
        )}
      </div>
      {sel.size > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-md border border-accent p-2 text-sm">
          <span>{sel.size} seleccionados</span>
          {can("productos.publicar") && <>
            <button className={btn} onClick={() => publicar([...sel], true)}>Publicar en la tienda</button>
            <button className={btn} onClick={() => publicar([...sel], false)}>Ocultar de la tienda</button>
          </>}
          {can("productos.costos") && can("productos.precios") && (
            <button className={btn} onClick={() => aplicarSugerido([...sel])}>Aplicar precio sugerido</button>
          )}
          <button className={btn} onClick={() => setSel(new Set())}>Limpiar</button>
        </div>
      )}

      {rapido && (
        <p className="text-sm text-muted">
          Modo conteo: escribí el stock contado {can("productos.costos") && "o el costo neto "}y pasá al siguiente con Tab o Enter; se guarda al salir de la celda.
          El stock queda registrado como conteo real; al cambiar el costo el precio no se toca (después podés usar &quot;Aplicar precio sugerido&quot;).
        </p>
      )}
      {uso === "vtas" ? (
        // Ly: vista venta, planilla de columnas fijas. Cantidad = base para fraccionar (minimo 1: el precio de la
        // fraccion sale de costo/cantidad*fraccion). Stock y nombre editables; seccion se elige entre las existentes.
        // Precios y EAN solo lectura; el codigo interno del sistema no se muestra. La ultima modificacion la pone el
        // sistema. El producto abre el formulario con los datos que no van en la grilla.
        <div className="overflow-x-auto rounded-md border border-line bg-panel">
          <table className="w-full text-sm">
            <thead className="text-left text-muted bg-hover/50">
              <tr className="border-b border-line">
                <th className="p-2 text-right w-28">Precio reventa</th>
                <th className="p-2 text-right w-28">Precio público</th>
                <th className="p-2 min-w-48">Producto</th>
                <th className="p-2 w-32">EAN</th>
                <th className="p-2 w-36">Imagen</th>
                <th className="p-2 text-center w-24">Cantidad</th>
                <th className="p-2">Fracciones</th>
                <th className="p-2 text-center w-24">Stock mínimo</th>
                <th className="p-2 text-center w-32">Stock</th>
                <th className="p-2 text-center w-14">Web</th>
                <th className="p-2 w-36">Sección</th>
                <th className="p-2 w-40">Descripción</th>
                <th className="p-2 whitespace-nowrap">Última modificación</th>
              </tr>
            </thead>
            <tbody>
              {visiblesPag.map((p) => {
                return (
                <tr key={p.id_producto} className={"border-t border-line hover:bg-hover/30" + (p.estado !== "ACTIVO" ? " opacity-60" : "")}>
                  <td className="p-2 text-right font-mono">${Number(p.precio_reventa).toLocaleString("es-AR")}</td>
                  <td className="p-2 text-right font-mono">${Number(p.precio_publico).toLocaleString("es-AR")}</td>
                  <td className="p-2">
                    <input key={`nom-${p.id_producto}-${p.nombre}`} defaultValue={p.nombre} disabled={!can("productos.datos")} onBlur={(e) => actualizarCostoRapido(p, "nombre", e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} aria-label={`Nombre de ${p.nombre}`} className="w-52 rounded border border-line bg-panel px-1 py-0.5 text-sm disabled:opacity-60" />
                  </td>
                  <td className="p-2 font-mono text-xs">{p.codigo_ean || "—"}</td>
                  <td className="p-2">
                    <div className="flex items-center gap-1">
                      {p.imagen_url ? <img src={p.imagen_url} alt="" className="size-8 shrink-0 rounded border border-line object-contain" /> : <span className="shrink-0 text-xs text-muted">No</span>}
                      <input key={`img-${p.id_producto}-${p.imagen_url}`} type="url" disabled={!can("productos.imagen")} defaultValue={p.imagen_url ?? ""} aria-label={`URL de imagen de ${p.nombre}`} title="URL de la foto. Vacío = sin foto." placeholder="URL" className="w-24 rounded border border-line bg-panel px-1 py-0.5 text-xs disabled:opacity-60" onBlur={(e) => guardarImagenGrilla(p, e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} />
                    </div>
                  </td>
                  <td className="p-2 text-center">
                    {p.id_producto_padre ? <span className="text-xs text-muted">padre</span> : (
                      <input key={`cant-${p.id_producto}-${p.cantidad_fraccion ?? ""}`} type="number" min={1} step="any" disabled={!can("productos.datos")} defaultValue={p.cantidad_fraccion ?? ""} aria-label={`Cantidad para fraccionar de ${p.nombre}`} title="Cantidad base para fraccionar (mínimo 1). El precio de la fracción sale de costo/cantidad*fracción. Vacío = no fraccionado." placeholder="Cant." className="w-20 rounded border border-line bg-panel px-1 py-0.5 text-center font-mono text-sm disabled:opacity-60" onBlur={(e) => actualizarCantidadFraccion(p, e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} />
                    )}
                  </td>
                  <td className="p-2">
                    {p.id_producto_padre ? <span className="text-xs text-muted">hija</span> : (
                      <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs">
                        {!(p.cantidad_fraccion && p.cantidad_fraccion > 0) && <span className="text-muted">Cargá la Cantidad para fraccionar</span>}
                        {opcionesPresentacion(p.categoria, p.cantidad_fraccion).map((n) => {
                          const existe = presPorPadre.get(p.id_producto!)?.has(n) ?? false;
                          const quimico = String(p.categoria ?? "").trim().toUpperCase() === "QUÍMICOS";
                          const sinCantidad = quimico && !(p.cantidad_fraccion && p.cantidad_fraccion > 0);
                          // Precio de la fraccion: costo neto / cantidad base * fraccion (ej: 9338,84 / 20 * x5).
                          const precioFr = p.cantidad_fraccion && p.cantidad_fraccion > 0 && p.costo_unitario > 0
                            ? (p.costo_unitario / p.cantidad_fraccion) * n : null;
                          return (
                            <label key={n} title={existe ? `Ya existe ${etiquetaPresentacion(p.categoria, n)}` : sinCantidad ? "Cargá la Cantidad para habilitar" : `Ver cálculo y crear ${etiquetaPresentacion(p.categoria, n)} (usa la Cantidad de la grilla)`} className="flex items-center gap-1">
                              <input type="checkbox" className="accent-accent" checked={existe} disabled={existe || sinCantidad || !can("productos.datos")} onChange={() => abrirVistaPreviaFraccion(p, n)} />
                              {etiquetaPresentacion(p.categoria, n)}
                              {precioFr != null && <span className="font-mono text-[11px] text-muted">${precioFr.toLocaleString("es-AR", { maximumFractionDigits: 2 })}</span>}
                            </label>
                          );
                        })}
                      </div>
                    )}
                  </td>
                  <td className="p-2 text-center">
                    <input key={`min-${p.id_producto}-${p.stock_minimo ?? ""}`} type="number" min={0} step="any" disabled={!can("productos.stock")} defaultValue={p.stock_minimo ?? ""} aria-label={`Stock mínimo de ${p.nombre}`} className="w-16 rounded border border-line bg-panel px-1 py-0.5 text-center text-sm disabled:opacity-60" onBlur={(e) => actualizarCostoRapido(p, "stock_minimo", Number(e.target.value))} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} />
                  </td>
                  <td className="p-2 text-center">
                    {p.id_producto_padre ? <span className="text-xs text-muted" title="El stock es el del producto padre">padre</span> : (
                      <div className="flex items-center justify-center gap-1">
                        <button type="button" className="size-6 rounded border border-line bg-panel hover:bg-hover" disabled={!can("productos.stock")} onClick={() => cambiarStockRapido(p, -1)} aria-label={`Restar uno a ${p.nombre}`}>−</button>
                        <input key={`stk-${p.id_producto}-${p.stock_actual}`} type="number" min={0} step="any" disabled={!can("productos.stock")} defaultValue={p.stock_actual} aria-label={`Stock de ${p.nombre}`} title="Stock: se guarda como conteo real" className={`w-16 rounded border border-line bg-panel px-1 py-0.5 text-center font-mono text-sm disabled:opacity-60 ${p.stock_actual < 0 ? "text-neutral-500" : p.stock_actual <= p.stock_minimo ? "text-accent" : ""}`} onBlur={(e) => contar(p, e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} />
                        <button type="button" className="size-6 rounded border border-line bg-panel hover:bg-hover" disabled={!can("productos.stock")} onClick={() => cambiarStockRapido(p, 1)} aria-label={`Sumar uno a ${p.nombre}`}>+</button>
                      </div>
                    )}
                  </td>
                  <td className="p-2 text-center">
                    <input type="checkbox" checked={!!p.visible_web} disabled={!can("productos.publicar")} onChange={(e) => actualizarCostoRapido(p, "visible_web", e.target.checked)} title="Publicado en la tienda" />
                  </td>
                  <td className="p-2">
                    {(() => {
                      // Ly: sección fija (la lista de la tienda); se elige de esas opciones.
                      const opcs = p.seccion && !(SECCIONES as readonly string[]).includes(p.seccion)
                        ? [p.seccion, ...SECCIONES] : [...SECCIONES];
                      return (
                        <select key={`sec-${p.id_producto}-${p.seccion ?? ""}`} value={p.seccion ?? ""} disabled={!can("productos.datos")} onChange={(e) => actualizarCostoRapido(p, "seccion", e.target.value)} aria-label={`Sección de ${p.nombre}`} className="w-32 rounded border border-line bg-panel px-1 py-0.5 text-sm disabled:opacity-60">
                          {!p.seccion && <option value="">—</option>}
                          {opcs.map((s) => <option key={s} value={s}>{s}</option>)}
                        </select>
                      );
                    })()}
                  </td>
                  <td className="p-2">
                    <input key={`desc-${p.id_producto}-${p.descripcion ?? ""}`} defaultValue={p.descripcion ?? ""} disabled={!can("productos.datos")} onBlur={(e) => actualizarCostoRapido(p, "descripcion", e.target.value)} placeholder="Descripción" aria-label={`Descripción de ${p.nombre}`} className="w-36 rounded border border-line bg-panel px-1 py-0.5 text-sm disabled:opacity-60" />
                  </td>
                  <td className="p-2 whitespace-nowrap text-xs text-muted">
                    {p.usuario_actualizacion || "—"}
                    {p.fecha_actualizacion ? <span className="block">{new Date(p.fecha_actualizacion).toLocaleString("es-AR")}</span> : null}
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
      // Ly: vista Costos (admin), planilla de columnas fijas. El ID del sistema no se edita;
      // la última modificación (usuario y fecha/hora) la pone el sistema.
      <div className="overflow-x-auto rounded-md border border-line bg-panel">
        <table className="w-full text-sm">
          <thead className="text-left text-muted bg-hover/50">
            <tr className="border-b border-line">
              <th className="p-2 w-24">ID</th>
              <th className="p-2 min-w-56">Producto</th>
              <th className="p-2 text-right w-28">Costo s/IVA</th>
              <th className="p-2 text-center w-20">Desc. %</th>
              <th className="p-2 text-center w-14">IVA</th>
              <th className="p-2 text-center w-20">Perc. IIBB</th>
              <th className="p-2 text-center w-20">Perc. IVA</th>
              <th className="p-2 text-right w-28">Total</th>
              <th className="p-2 text-right w-20">Margen</th>
              <th className="p-2 text-right w-28">P. público</th>
              <th className="p-2 text-right w-28">Reventa</th>
              <th className="p-2 text-center w-16">Insumo</th>
              <th className="p-2 text-center w-20">Comprar</th>
              <th className="p-2 w-36">Categoría</th>
              <th className="p-2 min-w-40">Proveedor</th>
              <th className="p-2 w-36">EAN</th>
              <th className="p-2 w-36">Imagen</th>
              <th className="p-2 text-center w-24">Cantidad</th>
              <th className="p-2">Fracciones</th>
              <th className="p-2 text-right w-24">Ingresos</th>
              <th className="p-2 text-center w-24">Stock mínimo</th>
              <th className="p-2 text-center w-24">Stock</th>
              <th className="p-2 text-center w-14">Web</th>
              <th className="p-2 w-28">Sección</th>
              <th className="p-2 w-40">Descripción</th>
              <th className="p-2 whitespace-nowrap">Última modificación</th>
              <th className="p-2 w-20">Acciones</th>
            </tr>
          </thead>
          <tbody>
            {visiblesPag.map((p) => (
              <tr key={p.id_producto} className={"border-t border-line hover:bg-hover/30" + (p.estado !== "ACTIVO" ? " opacity-60" : "")}>
                <td className="p-2 font-mono text-xs" title="ID del sistema (no se edita)">{p.codigo_interno}</td>
                <td className="p-2">
                  <input key={`nom-${p.id_producto}-${p.nombre}`} defaultValue={p.nombre} disabled={!can("productos.datos")} onBlur={(e) => actualizarCostoRapido(p, "nombre", e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} aria-label={`Nombre de ${p.nombre}`} className="w-56 rounded border border-line bg-panel px-1 py-0.5 text-sm disabled:opacity-60" />
                </td>
                <td className="p-2 text-right">
                  <CeldaEditable valor={p.costo_unitario} onGuardar={(v) => actualizarCostoRapido(p, "costo_unitario", Number(v))} />
                </td>
                <td className="p-2 text-center">
                  <CeldaEditable valor={p.descuento_pct} onGuardar={(v) => actualizarCostoRapido(p, "descuento_pct", Number(v))} />
                </td>
                <td className="p-2 text-center">
                  <input type="checkbox" checked={p.tiene_iva} onChange={(e) => actualizarCostoRapido(p, "tiene_iva", e.target.checked)} title="Tiene IVA" />
                </td>
                <td className="p-2 text-center">
                  <CeldaEditable valor={p.percepcion_pct} onGuardar={(v) => actualizarCostoRapido(p, "percepcion_pct", Number(v))} />
                </td>
                <td className="p-2 text-center">
                  <CeldaEditable valor={p.retencion_pct} onGuardar={(v) => actualizarCostoRapido(p, "retencion_pct", Number(v))} />
                </td>
                <td className="p-2 text-right font-mono">
                  ${costoConImpuestos(p.costo_unitario, p).toLocaleString("es-AR", { minimumFractionDigits: 2 })}
                </td>
                <td className="p-2 text-right font-mono">
                  {(() => {
                    const conIva = costoConImpuestos(p.costo_unitario, p);
                    if (!(p.precio_publico > 0) || !(conIva > 0)) return <span className="text-muted">—</span>;
                    const m = (p.precio_publico / conIva - 1) * 100;
                    return <span className={m < 20 ? "text-accent" : "text-neutral-600"}>{m.toFixed(0)}%</span>;
                  })()}
                </td>
                <td className="p-2 text-right">
                  <CeldaEditable valor={p.precio_publico} onGuardar={(v) => actualizarCostoRapido(p, "precio_publico", Number(v))} />
                </td>
                <td className="p-2 text-right">
                  <CeldaEditable valor={p.precio_reventa} onGuardar={(v) => actualizarCostoRapido(p, "precio_reventa", Number(v))} />
                </td>
                <td className="p-2 text-center">
                  <input type="checkbox" checked={!!p.es_insumo} disabled={!can("productos.costos")} onChange={(e) => actualizarCostoRapido(p, "es_insumo", e.target.checked)} title="Insumo: no se vende ni entra en la lista de compra" />
                </td>
                <td className="p-2 text-right font-mono">
                  {p.comprar > 0
                    ? <span className={p.stock_actual <= p.stock_minimo ? "font-semibold text-accent" : ""}>{p.comprar}</span>
                    : <span className="text-muted">—</span>}
                </td>
                <td className="p-2">
                  <select aria-label={`Categoría de ${p.nombre}`} className="w-full rounded border border-line bg-panel px-1 py-0.5 text-sm disabled:opacity-60" disabled={!can("productos.datos")} value={p.categoria ?? ""} onChange={(e) => actualizarCategoria(p, e.target.value)}>
                    {!CATEGORIAS.includes(p.categoria as (typeof CATEGORIAS)[number]) && <option value={p.categoria ?? ""}>{p.categoria || "Sin categoría"}</option>}
                    {CATEGORIAS.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </td>
                <td className="p-2 text-xs" title="Proveedores vinculados por alias, compras o listas">
                  {(() => {
                    const ids = provDe.get(p.id_producto!);
                    if (!ids || ids.size === 0) return <span className="text-muted">—</span>;
                    return [...ids].map((idv) => proveedores.find((x) => x.id === idv)?.nombre ?? "").filter(Boolean).join(", ");
                  })()}
                </td>
                <td className="p-2">
                  <input key={`ean-${p.id_producto}-${p.codigo_ean ?? ""}`} defaultValue={p.codigo_ean ?? ""} disabled={!can("productos.datos")} onBlur={(e) => actualizarCostoRapido(p, "codigo_ean", e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} aria-label={`EAN de ${p.nombre}`} placeholder="EAN" className="w-28 rounded border border-line bg-panel px-1 py-0.5 font-mono text-xs disabled:opacity-60" />
                </td>
                <td className="p-2">
                  <div className="flex items-center gap-1">
                    {imagenEfectiva(p) ? (
                      <img src={imagenEfectiva(p)} alt="" className="size-8 shrink-0 rounded border border-line object-contain" />
                    ) : <span className="shrink-0 text-xs text-muted">No</span>}
                    <input key={`img-${p.id_producto}-${p.imagen_url}`} type="url" disabled={!can("productos.imagen")} defaultValue={p.imagen_url ?? ""} aria-label={`URL de imagen de ${p.nombre}`} title="URL de la foto. Vacío = sin foto." placeholder="URL" className="w-24 rounded border border-line bg-panel px-1 py-0.5 text-xs disabled:opacity-60" onBlur={(e) => guardarImagenGrilla(p, e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} />
                  </div>
                </td>
                <td className="p-2 text-center">
                  {p.id_producto_padre ? <span className="text-xs text-muted">padre</span> : (
                    <input key={`cant-${p.id_producto}-${p.stock_actual}`} type="number" min={0} step="any" disabled={!can("productos.stock")} defaultValue={p.stock_actual} aria-label={`Cantidad de ${p.nombre}`} title="Cantidad real: se guarda como conteo" className="w-20 rounded border border-line bg-panel px-1 py-0.5 text-center font-mono text-sm disabled:opacity-60" onBlur={(e) => contar(p, e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} />
                  )}
                </td>
                <td className="p-2">
                  {p.id_producto_padre ? <span className="text-xs text-muted">hija</span> : (
                    <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs">
                      <input key={`fr-${p.id_producto}-${p.cantidad_fraccion ?? ""}`} type="number" min={0} step="any" disabled={!can("productos.datos")} defaultValue={p.cantidad_fraccion ?? ""} aria-label={`Cantidad de fraccionamiento de ${p.nombre}`} title="Cantidad base del fraccionamiento (ej: 15 para bolsa de 15 kg). Vacío = no fraccionado." placeholder="Cant." className="w-16 rounded border border-line bg-panel px-1 py-0.5 text-center font-mono disabled:opacity-60" onBlur={(e) => actualizarCantidadFraccion(p, e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} />
                      {opcionesPresentacion(p.categoria, p.cantidad_fraccion).map((n) => {
                        const existe = presPorPadre.get(p.id_producto!)?.has(n) ?? false;
                        const quimico = String(p.categoria ?? "").trim().toUpperCase() === "QUÍMICOS";
                        const sinCantidad = quimico && !(p.cantidad_fraccion && p.cantidad_fraccion > 0);
                        return (
                          <label key={n} title={existe ? `Ya existe ${etiquetaPresentacion(p.categoria, n)}` : sinCantidad ? "Cargá la Cant. de la grilla para habilitar" : `Ver cálculo y crear ${etiquetaPresentacion(p.categoria, n)} (usa la Cant. de la grilla)`} className="flex items-center gap-1">
                            <input type="checkbox" className="accent-accent" checked={existe} disabled={existe || sinCantidad || !can("productos.datos")} onChange={() => abrirVistaPreviaFraccion(p, n)} />
                            {etiquetaPresentacion(p.categoria, n)}
                          </label>
                        );
                      })}
                    </div>
                  )}
                </td>
                <td className="p-2 text-right font-mono text-xs" title="Total ingresado según el historial importado">
                  {Number(p.ingresos_base ?? 0) ? Number(p.ingresos_base).toLocaleString("es-AR") : <span className="text-muted">—</span>}
                </td>
                <td className="p-2 text-center">
                  <input key={`min-${p.id_producto}-${p.stock_minimo ?? ""}`} type="number" min={0} step="any" disabled={!can("productos.stock")} defaultValue={p.stock_minimo ?? ""} aria-label={`Stock mínimo de ${p.nombre}`} className="w-16 rounded border border-line bg-panel px-1 py-0.5 text-center text-sm disabled:opacity-60" onBlur={(e) => actualizarCostoRapido(p, "stock_minimo", Number(e.target.value))} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} />
                </td>
                <td className="p-2 text-center">
                  {p.id_producto_padre ? (
                    <div className="text-center text-xs text-muted" title="El stock es el del producto padre">padre</div>
                  ) : (
                    <div className="flex items-center justify-center gap-2">
                      <button className="size-6 rounded border border-line bg-panel hover:bg-hover" disabled={!can("productos.stock")} onClick={() => cambiarStockRapido(p, -1)} aria-label={`Restar uno a ${p.nombre}`}>-</button>
                      <span className={`w-10 text-center font-mono ${p.stock_actual < 0 ? "text-neutral-500" : p.stock_actual <= p.stock_minimo ? "text-accent" : ""}`}>{p.stock_actual}</span>
                      <button className="size-6 rounded border border-line bg-panel hover:bg-hover" disabled={!can("productos.stock")} onClick={() => cambiarStockRapido(p, 1)} aria-label={`Sumar uno a ${p.nombre}`}>+</button>
                    </div>
                  )}
                </td>
                <td className="p-2 text-center">
                  <input type="checkbox" checked={!!p.visible_web} disabled={!can("productos.publicar")} onChange={(e) => actualizarCostoRapido(p, "visible_web", e.target.checked)} title="Publicado en la tienda" />
                </td>
                <td className="p-2">
                  <input key={`sec-${p.id_producto}-${p.seccion ?? ""}`} defaultValue={p.seccion ?? ""} disabled={!can("productos.datos")} onBlur={(e) => actualizarCostoRapido(p, "seccion", e.target.value)} placeholder="Sección" aria-label={`Sección de ${p.nombre}`} className="w-24 rounded border border-line bg-panel px-1 py-0.5 text-sm disabled:opacity-60" />
                </td>
                <td className="p-2">
                  <input key={`desc-${p.id_producto}-${p.descripcion ?? ""}`} defaultValue={p.descripcion ?? ""} disabled={!can("productos.datos")} onBlur={(e) => actualizarCostoRapido(p, "descripcion", e.target.value)} placeholder="Descripción" aria-label={`Descripción de ${p.nombre}`} className="w-36 rounded border border-line bg-panel px-1 py-0.5 text-sm disabled:opacity-60" />
                </td>
                <td className="p-2 whitespace-nowrap text-xs text-muted">
                  {p.usuario_actualizacion || "—"}
                  {p.fecha_actualizacion ? <span className="block">{new Date(p.fecha_actualizacion).toLocaleString("es-AR")}</span> : null}
                </td>
                <td className="p-2 text-right">
                  <div className="flex justify-end gap-1">
                    <button className="p-1 hover:text-accent" title="Editar" onClick={() => setForm(p)}>✏️</button>
                    <button className="p-1 hover:text-accent" title="Estado" onClick={() => alternarEstado(p)}>🔄</button>
                    <button className="p-1 hover:text-neutral-500" title="Borrar" onClick={() => borrar(p)}>🗑️</button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      )}
      <div className="flex items-center justify-between text-sm text-muted">
        <span>{filtrados.length} productos · página {pag + 1} de {paginas}</span>
        <div className="flex gap-2">
          <button className={btn} disabled={pag === 0} onClick={() => setPagina(pag - 1)}>Anterior</button>
          <button className={btn} disabled={pag >= paginas - 1} onClick={() => setPagina(pag + 1)}>Siguiente</button>
        </div>
      </div>

      {nuevo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="max-h-[90vh] w-full max-w-2xl space-y-4 overflow-y-auto rounded-lg border border-line bg-panel p-4">
            <h2 className="text-lg font-semibold">Nuevo producto</h2>
            <ProductoForm vista="gestion" puede={can} verMargenes={esAdmin}
              onCancelar={() => setNuevo(false)}
              onListo={() => { setNuevo(false); setMsg("Producto creado."); cargar(); }} />
          </div>
        </div>
      )}

      {vistaPrevia && (() => {
        const { p, n } = vistaPrevia;
        const cant = Number(p.cantidad_fraccion);
        const pr = presentacionFraccion(margenes, { costoBolsa: costoBolsaLimpio(p), contenidoBolsa: cant, n, categoria: p.categoria, tipo: p.tipo_fraccion || null, impuestos: p, envases });
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
            <div className="w-full max-w-lg space-y-3 rounded-lg border border-line bg-panel p-4">
              <h2 className="text-lg font-semibold">Vista previa: {etiquetaPresentacion(p.categoria, n)}</h2>
              <p className="text-sm text-muted">Producto padre: {p.nombre}</p>
              <div className="space-y-1 rounded-md border border-line p-3 text-sm">
                <div className="flex justify-between"><span>Cant. (cantidad base)</span><b className="font-mono">{cant}</b></div>
                <div className="flex justify-between"><span>Presentación a crear</span><b className="font-mono">{etiquetaPresentacion(p.categoria, n)}</b></div>
                <div className="flex justify-between"><span>Nombre del hijo</span><b className="truncate pl-3">{nombreHijo(p.nombre, p.categoria, n, p.tipo_fraccion)}</b></div>
                {can("productos.costos") && (
                  <div className="flex justify-between"><span>Costo del hijo</span><b className="font-mono">{pr.costo > 0 ? "$" + pr.costo.toLocaleString("es-AR") : "—"}</b></div>
                )}
                {can("productos.precios") && (
                  <>
                    <div className="flex justify-between"><span>Precio público</span><b className="font-mono">{pr.precio > 0 ? "$" + pr.precio.toLocaleString("es-AR") : "sin precio"}</b></div>
                    <div className="flex justify-between"><span>Precio reventa</span><b className="font-mono">{pr.reventa > 0 ? "$" + pr.reventa.toLocaleString("es-AR") : "sin precio"}</b></div>
                  </>
                )}
              </div>
              <p className="font-mono text-xs text-muted">
                Costo = costo del bulto ({p.costo_unitario}) ÷ {cant} × {n} = {pr.costo}
              </p>
              <div className="flex justify-end gap-2">
                <button className={btn} onClick={() => setVistaPrevia(null)}>Cancelar</button>
                <button className={btn + " !border-accent !bg-accent !text-accent-fg hover:!bg-accent"} onClick={() => confirmarFraccionGrilla()}>Confirmar y crear</button>
              </div>
            </div>
          </div>
        );
      })()}

      {form && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="max-h-[90vh] w-full max-w-2xl space-y-3 overflow-y-auto rounded-lg border border-line bg-panel p-4">
            <h2 className="text-lg font-semibold">Editar producto</h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="text-sm sm:col-span-2">Nombre*<input disabled={!can("productos.datos")} className={input} value={form.nombre} onChange={(e) => set("nombre", e.target.value)} /></label>
              {can("productos.costos") && (
              <div className="space-y-2 sm:col-span-2">
                {aux.conDesc ? (
                  <div className="grid grid-cols-3 gap-3">
                    <label className="text-sm">Costo de lista<input type="number" step="any" className={input} value={aux.lista} onChange={(e) => cambiaAux({ lista: Number(e.target.value) })} /></label>
                    <label className="text-sm">Descuento %<input type="number" step="any" className={input} value={aux.desc} onChange={(e) => cambiaAux({ desc: Number(e.target.value) })} /></label>
                    <label className="text-sm">Costo con descuento<input readOnly className={input + " opacity-70"} value={form.costo_unitario} /></label>
                  </div>
                ) : (
                  <label className="block text-sm">Costo neto (sin IVA)<input type="number" step="any" className={input} value={form.costo_unitario} onChange={numCalc("costo_unitario")} /></label>
                )}
                <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
                  <label><input type="checkbox" disabled={!can("productos.datos")} checked={form.tiene_iva} onChange={(e) => set("tiene_iva", e.target.checked)} /> IVA {IVA_PCT}%</label>
                  <span className="flex items-center gap-1">
                    <label><input type="checkbox" checked={form.percepcion_pct > 0} onChange={(e) => alternarImpuesto("percepcion_pct", e.target.checked)} /> Percepción</label>
                    {form.percepcion_pct > 0 && <input type="number" step="any" aria-label="Percepción %" className={input + " w-20 py-1"} value={form.percepcion_pct} onChange={numCalc("percepcion_pct")} />}
                  </span>
                  <span className="flex items-center gap-1">
                    <label><input type="checkbox" checked={form.retencion_pct > 0} onChange={(e) => alternarImpuesto("retencion_pct", e.target.checked)} /> Retención</label>
                    {form.retencion_pct > 0 && <input type="number" step="any" aria-label="Retención %" className={input + " w-20 py-1"} value={form.retencion_pct} onChange={numCalc("retencion_pct")} />}
                  </span>
                  <label><input type="checkbox" checked={aux.conDesc} onChange={(e) => {
                    // Con lista cargada, el costo vuelve a calcularse desde la lista con el descuento guardado; sin lista, no se aplica doble descuento.
                    const lista = listas.get(form.id_producto!)?.precio;
                    cambiaAux(e.target.checked && lista ? { conDesc: true, lista, desc: form.descuento_pct } : { conDesc: e.target.checked, lista: form.costo_unitario, desc: 0 });
                  }} /> Descuento{form.descuento_pct > 0 ? ` (${form.descuento_pct}% guardado)` : ""}</label>
                </div>
                <p className="text-xs text-muted">
                  Costo con impuestos: <b>${costoConImpuestos(form.costo_unitario, form).toLocaleString("es-AR")}</b>. El margen se aplica sobre el costo con IVA{form.tiene_iva ? ` (${IVA_PCT}%)` : " (sin IVA)"} + percepción + retención.
                </p>
              </div>
              )}
              {!can("productos.costos") && (
                <label className="text-sm sm:col-span-2"><input type="checkbox" disabled={!can("productos.datos")} checked={form.tiene_iva} onChange={(e) => set("tiene_iva", e.target.checked)} /> Tiene IVA</label>
              )}
              <label className="text-sm">Categoría*<input list="cats" disabled={!can("productos.datos")} className={input} value={form.categoria} onChange={(e) => set("categoria", e.target.value)} /></label>
              <datalist id="cats"><option value="ALIMENTOS" /><option value="ARTÍCULOS" /><option value="QUÍMICOS" /></datalist>
              <div className="text-sm">
                <span className="flex items-center justify-between">Fracción
                  <label className="text-xs"><input type="checkbox" disabled={!can("productos.datos")} checked={form.es_fraccion} onChange={(e) => set("es_fraccion", e.target.checked)} /> Se vende fraccionado</label>
                </span>
                <input disabled={!can("productos.datos")} className={input} placeholder="kg, litro, 250 cc…" value={form.tipo_fraccion} onChange={(e) => set("tipo_fraccion", e.target.value)} />
              </div>
              <label className="text-sm">Cantidad<input disabled={!can("productos.datos")} type="number" step="any" className={input} placeholder="ej: 15 (bolsa de 15 kg)" value={form.cantidad_fraccion ?? ""} onChange={(e) => set("cantidad_fraccion", e.target.value === "" ? null : Number(e.target.value))} /></label>
              {(form.es_fraccion || (form.cantidad_fraccion ?? 0) > 0) && !form.id_producto_padre && (
                <div className="sm:col-span-2 rounded-md border border-line p-2 text-sm">
                  <p className="mb-2 text-xs text-muted">Presentaciones: tildá las que quieras y se crean como productos al guardar.</p>
                  <div className="space-y-1">
                    {opcionesPresentacion(form.categoria, form.cantidad_fraccion).map((n) => {
                      const existe = items.find((i) => i.id_producto_padre === form.id_producto && i.cantidad_fraccion === n);
                      const pr = presentacionFraccion(margenes, { costoBolsa: costoBolsaLimpio(form), contenidoBolsa: form.cantidad_fraccion ?? 0, n, categoria: form.categoria, tipo: form.tipo_fraccion || null, impuestos: form, envases });
                      return (
                        <label key={n} className="grid cursor-pointer grid-cols-[auto_1fr_auto] items-center gap-3 text-xs">
                          <input type="checkbox" className="accent-accent" disabled={!!existe || !can("productos.datos")}
                            checked={!!existe || presSel.includes(n)}
                            onChange={(e) => setPresSel((s) => (e.target.checked ? [...s, n] : s.filter((x) => x !== n)))} />
                          <span className="truncate font-medium">{existe ? `✓ ${existe.nombre}` : nombreHijo(form.nombre || "Producto", form.categoria, n, form.tipo_fraccion)}</span>
                          <span className="font-mono text-muted">
                            {existe ? "guardada" : `${can("productos.costos") ? `costo ${pr.costo > 0 ? "$" + pr.costo.toLocaleString("es-AR") : "—"}` : ""}${can("productos.precios") ? ` · ${pr.precio > 0 ? "$" + pr.precio.toLocaleString("es-AR") : "sin precio"}` : ""}`}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}
              <label className="text-sm">URL de imagen<input disabled={!can("productos.imagen")} className={input} value={form.imagen_url} onChange={(e) => set("imagen_url", e.target.value)} /></label>
              <label className="text-sm sm:col-span-2"><input type="checkbox" disabled={!can("productos.publicar")} checked={form.visible_web} onChange={(e) => set("visible_web", e.target.checked)} /> Visible en la web</label>
              <label className="text-sm">Precio público{form.precio_referencia && <span className="ml-1 text-xs text-muted">(referencia de carga masiva: se quita al cargar el costo)</span>}<input disabled={!can("productos.precios")} type="number" step="any" className={input} value={form.precio_publico} onChange={precioManual} /></label>
              <label className="text-sm">Precio reventa<input readOnly={!aux.verReventa || !can("productos.precios")} type="number" step="any" className={input + (aux.verReventa ? "" : " opacity-70")} value={form.precio_reventa} onChange={num("precio_reventa")} /></label>
              <div className="flex flex-wrap gap-4 text-sm sm:col-span-2">
                {esAdmin && can("productos.costos") && <label><input type="checkbox" checked={aux.verMargen} onChange={(e) => cambiaAux({ verMargen: e.target.checked })} /> Mostrar / editar margen</label>}
                {can("productos.precios") && <label><input type="checkbox" checked={aux.verReventa} onChange={(e) => cambiaAux({ verReventa: e.target.checked })} /> Editar precio de reventa</label>}
              </div>
              {aux.verMargen && esAdmin && can("productos.costos") && (
                <label className="text-sm sm:col-span-2">Margen público % (sugerido según categoría)<input type="number" step="any" className={input} value={form.margen_publico} onChange={numCalc("margen_publico")} /></label>
              )}
              {aux.verReventa && (
                <label className="text-sm sm:col-span-2">Reventa como % del precio público<input type="number" step="any" className={input} value={aux.pct} onChange={(e) => cambiaAux({ pct: Number(e.target.value) })} /></label>
              )}
              <label className="text-sm">Stock actual<input readOnly className={input + " opacity-70"} value={form.stock_actual} title="Se cambia con un conteo (botón Conteo / costos rápido) o con ingresos y ventas" /></label>
              <label className="text-sm">Stock mínimo<input disabled={!can("productos.stock")} type="number" step="any" className={input} value={form.stock_minimo} onChange={num("stock_minimo")} /></label>
            </div>
            <details className="rounded-md border border-line p-2 text-sm">
              <summary className="cursor-pointer text-muted">Otros datos: código, marca y descripción</summary>
              <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="text-sm">Código interno*<input disabled={!can("productos.datos")} className={input} value={form.codigo_interno} onChange={(e) => set("codigo_interno", e.target.value)} /></label>
                <label className="text-sm">Marca<input disabled={!can("productos.datos")} className={input} value={form.marca} onChange={(e) => set("marca", e.target.value)} /></label>
                <label className="text-sm sm:col-span-2">Descripción<textarea disabled={!can("productos.datos")} className={input} rows={2} value={form.descripcion} onChange={(e) => set("descripcion", e.target.value)} /></label>
              </div>
            </details>
            <div className="flex justify-end gap-2">
              <button className={btn} onClick={() => setForm(null)}>Cancelar</button>
              <button className={btn} onClick={() => guardar(true)}>Guardar y siguiente</button>
              <button className={btn + " !border-accent !bg-accent !text-accent-fg hover:!bg-accent"} onClick={() => guardar()}>Guardar</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// Celda del modo conteo (con key = valor guardado, se reinicia al cambiar): guarda al salir (Tab o clic afuera); Enter pasa a la celda de abajo; Escape descarta.
function Celda({ valor, etiqueta, onGuardar }: { valor: number; etiqueta: string; onGuardar: (v: string) => void }) {
  const [v, setV] = useState(String(valor));
  return (
    <input inputMode="decimal" aria-label={etiqueta} className="w-24 rounded-md border border-line bg-panel px-2 py-1 text-right text-sm outline-none focus:border-accent"
      value={v} onFocus={(e) => e.target.select()} onChange={(e) => setV(e.target.value)} onBlur={() => onGuardar(v)}
      onKeyDown={(e) => {
        if (e.key === "Escape") { setV(String(valor)); return; }
        if (e.key !== "Enter") return;
        e.preventDefault();
        const td = e.currentTarget.closest("td"), tr = td?.closest("tr");
        const sig = tr?.nextElementSibling?.children[td!.cellIndex]?.querySelector("input");
        if (sig) sig.focus(); else e.currentTarget.blur();
      }} />
  );
}
