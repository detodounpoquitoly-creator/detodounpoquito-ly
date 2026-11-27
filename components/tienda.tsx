"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { X, Trash2, Menu, Plus } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { esDe, type Mascota } from "@/components/mascotas";
import CargaTienda from "@/components/carga-tienda";
import type { ConfigCarga } from "@/lib/apariencia-carga";
import ResumenCliente, { type Item } from "@/components/crecimiento/ResumenCliente";
import CompartirReferido from "@/components/crecimiento/CompartirReferido";
import BotonCompartirOferta from "@/components/crecimiento/BotonCompartirOferta";
import PanelLateral, { type Conteos } from "@/components/tienda/panel-lateral";
import Asistente, { type Respuesta } from "@/components/tienda/asistente";
import { CARRITO_KEY, capturarRef, leerRef, registrarEvento } from "@/lib/crecimiento";
import { SECCION_FRACCIONADOS, nombreSeccion, seccionesDe, subseccionFraccionadoDePadre } from "@/lib/secciones-tienda";

const tieneImagen = (p: { imagen_url?: string | null }) => !!p.imagen_url?.trim();
export type Prod = { id_producto:number; nombre:string; marca:string|null; categoria:string; es_fraccion:boolean; tipo_fraccion:string|null; precio_publico:number|null; precio_oferta:number|null; disponible:boolean; imagen_url?:string|null; id_producto_padre?:number|null; cantidad_fraccion?:number|null };
export type Medio = { id_medio:number; nombre:string };
const money = (n:number) => n.toLocaleString("es-AR", { style:"currency", currency:"ARS", maximumFractionDigits:2 });
const precioDe = (p:Prod) => Number(p.precio_oferta ?? p.precio_publico ?? 0);
// Rótulo de una presentación: "1 kg", "3 kg", "20 kg". Si no tiene cantidad/unidad, usa el nombre.
const etiquetaPresentacion = (p:Prod) => p.cantidad_fraccion != null && p.tipo_fraccion ? `${Number(p.cantidad_fraccion)} ${p.tipo_fraccion}` : p.nombre;
const num = (s:string) => Number(s.replace(",", ".")) || 0;
const KEY = CARRITO_KEY;
// Se guarda al cerrar el asistente, para no volver a mostrarlo en cada visita.
const CLAVE_ASISTENTE = "dtup-asistente-visto";

// Foto del producto; si no tiene (o no carga), se muestra el logo del local.
function Foto({ url, alt }: { url?: string | null; alt: string }) {
  const [falla, setFalla] = useState(false);
  const logo = !url || falla;
  return (
    <div className="mb-3 grid aspect-square place-items-center overflow-hidden rounded-xl bg-bg">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={logo ? "/logo-sin-fondo.png" : url!} alt={logo ? "De Todo Un Poquito" : alt} loading="lazy"
        onError={() => { if (!logo) setFalla(true); }}
        className={logo ? "size-1/2 object-contain opacity-60 dark:invert" : "size-full object-cover"} />
    </div>
  );
}

export default function Tienda({ productos, medios, logueado, carga }: { productos:Prod[]; medios:Medio[]; logueado:boolean; carga:ConfigCarga }) {
  const [cat, setCat] = useState("Todas");
  const [seccion, setSeccion] = useState(""); // "" = todas las secciones (lib/secciones-tienda.ts)
  const [mascota, setMascota] = useState<Mascota | null>(null);
  const [q, setQ] = useState("");
    const [precioMin, setPrecioMin] = useState<number | null>(null);
    const [precioMax, setPrecioMax] = useState<number | null>(null);
  const [cart, setCart] = useState<Record<number,string>>({});
  const [abierto, setAbierto] = useState(false);
  // Medio de pago por defecto: el primero de la lista (la lista viene del servidor, no cambia en la visita).
  const [medio, setMedio] = useState(() => (medios[0] ? String(medios[0].id_medio) : "")); const [nota, setNota] = useState("");
  // Datos de contacto cuando compra un invitado (sin cuenta).
  const [nombre, setNombre] = useState(""); const [telefono, setTelefono] = useState("");
  const [msg, setMsg] = useState<{ok:boolean;t:string}|null>(null); const [env, setEnv] = useState(false);
  const [listo, setListo] = useState(false); // carrito leído del navegador: recién ahí se guarda
  // Orden aleatorio de la grilla: se sortea en el navegador al montar (no en el servidor, para no romper la hidratación).
  const [orden, setOrden] = useState<number[] | null>(null);
  const [pedidoHecho, setPedidoHecho] = useState(false);
  const [descuento, setDescuento] = useState<{ pct:number; motivo:string } | null>(null);
  // El asistente se abre solo cuando el cliente aprieta «Ayudame a elegir».
  const [asistente, setAsistente] = useState(false);
  // Con el asistente abierto se oculta el botón flotante de WhatsApp (tapaba «Saltar»).
  useEffect(() => {
    if (!asistente) return;
    document.body.dataset.asistente = "1";
    return () => { delete document.body.dataset.asistente; };
  }, [asistente]);
  const [menuMovil, setMenuMovil] = useState(false);
  const [recien, setRecien] = useState<number | null>(null); // producto recién agregado: su botón muestra "✓ Agregado" un momento

  // Links que llegan a la tienda: ?ref= código de quien recomendó, ?p= producto compartido,
  // ?repetir= producto del aviso de reposición, ?carrito=1 abre el carrito (después de "Repetir pedido").
  useEffect(() => {
    let inicial: Record<number,string> = {};
    try { const s = localStorage.getItem(KEY); if (s) inicial = JSON.parse(s); } catch {}
    // Se lee solo en el navegador, después de montar: en el servidor no hay localStorage y el HTML no debe cambiar al hidratar.
    const u = new URL(window.location.href);
    capturarRef(u.searchParams.get("ref"));
    const p = productos.find((x) => x.id_producto === Number(u.searchParams.get("p")));
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setQ((actual) => (p ? p.nombre : actual));
    const rep = productos.find((x) => x.id_producto === Number(u.searchParams.get("repetir")));
    if (rep) { registrarEvento("click_reposicion", rep.id_producto); inicial = { ...inicial, [rep.id_producto]: inicial[rep.id_producto] ?? "1" }; }
    setAbierto((actual) => actual || Boolean(rep || u.searchParams.get("carrito")));
    if (rep || u.searchParams.get("carrito")) {
      u.searchParams.delete("repetir"); u.searchParams.delete("carrito");
      window.history.replaceState(null, "", u.pathname + u.search);
    }
    // Fisher-Yates sobre los IDs: cada recarga muestra el catálogo en otro orden.
    const ids = productos.map((p) => p.id_producto);
    for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; }
    setOrden(ids);
    setCart(inicial); setListo(true);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Avisa a la cabecera (carrito con perrito) cuando cambia el carrito, y abre el carrito cuando la cabecera lo pide.
  useEffect(() => { if (listo) try { localStorage.setItem(KEY, JSON.stringify(cart)); window.dispatchEvent(new Event("dtup-carrito-cambio")); } catch {} }, [cart, listo]);
  useEffect(() => { const abrir = () => setAbierto(true); window.addEventListener("dtup-abrir-carrito", abrir); return () => window.removeEventListener("dtup-abrir-carrito", abrir); }, []);
  // Descuento por recomendación que tendría el próximo pedido (lo decide la base; acá solo se muestra).
  useEffect(() => {
    if (!logueado) return;
    supabaseBrowser().rpc("descuento_pedido", { p_codigo: leerRef() }).then(({ data }) => {
      const d = (data as { pct:number; motivo:string }[] | null)?.[0];
      setDescuento(d ? { pct: Number(d.pct), motivo: d.motivo } : null);
    }, () => {});
  }, [logueado, pedidoHecho]);
  // El "✓ Agregado" del botón dura un momento y vuelve a "Agregar".
  useEffect(() => { if (recien === null) return; const t = setTimeout(() => setRecien(null), 1400); return () => clearTimeout(t); }, [recien]);

  const termino = q.trim().toLowerCase();
  // Fraccionados: los que tienen padre visible se despliegan bajo el padre; el resto se lista suelto.
  const catalogoIds = new Set(productos.map((p) => p.id_producto));
  const hijosDe = new Map<number, Prod[]>();
  const padresPorId = new Map<number, Prod>();
  for (const p of productos) {
    padresPorId.set(p.id_producto, p);
    if (p.es_fraccion && p.id_producto_padre != null && catalogoIds.has(p.id_producto_padre)) {
      const lista = hijosDe.get(p.id_producto_padre) ?? [];
      lista.push(p);
      hijosDe.set(p.id_producto_padre, lista);
    }
  }
  // Secciones de un producto: para no-fraccionados usa seccionesDe(nombre propio);
  // para fraccionados, las subsecciones de Alimentos vienen del NOMBRE DEL PADRE (regla del guion + palabra clave).
  const seccionesDeProducto = (p: Prod): string[] => {
    if (!p.es_fraccion || p.id_producto_padre == null) return seccionesDe(p);
    const padre = padresPorId.get(p.id_producto_padre);
    const sub = padre ? subseccionFraccionadoDePadre(padre.nombre) : null;
    const seccionesPadre = sub ? ["alimentos", sub] : [];
    // Secciones especiales del fraccionado por su propio nombre (saphirus, walker, hogar, etc.)
    const propias = seccionesDe(p).filter((s) => !s.startsWith("alimentos") && !s.startsWith("accesorios"));
    return [...new Set([...seccionesPadre, ...propias])];
  };
  // Cantidad por sección para el panel lateral (cuenta sobre todo el catálogo).
  // "Todas" no cuenta los fraccionados; "Fraccionados" cuenta solo los productos padre.
  // Va DESPUÉS de seccionesDeProducto: si se usa antes de declararla, la tienda se rompe al cargar.
  const conteosSeccion = useMemo<Conteos>(() => {
    const padres = new Set(productos.filter((h) => h.es_fraccion && h.id_producto_padre != null).map((h) => h.id_producto_padre));
    const c: Conteos = { "": productos.filter((p) => !p.es_fraccion && tieneImagen(p)).length, [SECCION_FRACCIONADOS]: productos.filter((p) => padres.has(p.id_producto)).length };
    for (const p of productos) for (const s of seccionesDeProducto(p)) c[s] = (c[s] ?? 0) + 1;
    return c;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [productos]);
  // "Todas" no muestra fraccionados (viven bajo su padre).
  const enSeccion = (p: Prod) => {
    if (seccion === "") return !p.es_fraccion;
    // Fraccionado con padre en el catálogo: se ve dentro de la tarjeta del padre, no como tarjeta suelta.
    if (p.es_fraccion && p.id_producto_padre != null && catalogoIds.has(p.id_producto_padre)) return false;
    const secs = seccionesDeProducto(p);
    return secs.includes(seccion);
  };
  // Ly: toda la tienda en orden alfabético (A→Z), siempre.
  const productosOrdenados = useMemo(
    () => [...productos].sort((a, b) => a.nombre.localeCompare(b.nombre, "es", { sensitivity: "base", numeric: true })),
    [productos],
  );
  // Vista principal ("Todos", sin búsqueda): se omiten los productos sin imagen. En búsquedas y otras secciones se ven todos.
  const vistaPrincipal = seccion === "" && termino === "";
  const visibles = productosOrdenados.filter((p) =>
          (!vistaPrincipal || tieneImagen(p)) &&
          (cat === "Todas" || p.categoria === cat) &&
          enSeccion(p) &&
          // Con Solo fraccionados se listan los padres (con sus presentaciones para elegir)
          // y los hijos huérfanos; los hijos con padre visible van dentro de la tarjeta del padre.
          (mascota === null || esDe(p.nombre, mascota)) &&
          (termino === "" || [p.nombre, p.marca ?? "", p.categoria].some((t) => t.toLowerCase().includes(termino))) &&
          (precioMin === null || precioDe(p) >= precioMin) &&
          (precioMax === null || precioDe(p) <= precioMax)
        );
  // Carga progresiva: 20 productos por vez; al llegar al final se suman 20 más. Se reinicia a 20 al cambiar filtros o búsqueda.
  const LOTE = 20;
  const [cuenta, setCuenta] = useState({ clave: "", n: LOTE });
  const claveFiltro = `${cat}|${seccion}|${mascota}|${precioMin}|${precioMax}|${termino}`;
  const cantidad = cuenta.clave === claveFiltro ? cuenta.n : LOTE;
  const mostrados = visibles.slice(0, cantidad);
  const hayMas = cantidad < visibles.length;
  const centinela = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = centinela.current;
    if (!el || !hayMas) return;
    const obs = new IntersectionObserver((es) => {
      if (es.some((e) => e.isIntersecting)) setCuenta({ clave: claveFiltro, n: cantidad + LOTE });
    }, { rootMargin: "400px" });
    obs.observe(el);
    return () => obs.disconnect();
  }, [hayMas, cantidad, claveFiltro]);
  const lineas = productos.filter((p) => cart[p.id_producto] !== undefined);
  const subtotal = lineas.reduce((a, p) => a + precioDe(p) * num(cart[p.id_producto]), 0);
  const montoDescuento = descuento ? Math.round(subtotal * descuento.pct) / 100 : 0;
  const total = subtotal - montoDescuento;
  // Invitados: no se ofrece Mercado Pago (el checkout online requiere cuenta); el resto se coordina por WhatsApp.
  const mediosVisibles = medios.filter((m) => logueado || !m.nombre.toLowerCase().includes("mercado"));
  const medioElegido = mediosVisibles.some((m) => String(m.id_medio) === medio) ? medio : (mediosVisibles[0] ? String(mediosVisibles[0].id_medio) : "");

  // Filtros activos, cada uno con su ✕ para quitarlo.
  const etiquetaSeccion = seccion === SECCION_FRACCIONADOS ? "Fraccionados" : nombreSeccion(seccion);
  const chips: { k:string; t:string; quitar:() => void }[] = [];
  if (cat !== "Todas") chips.push({ k:"cat", t:cat, quitar:() => setCat("Todas") });
  if (seccion && etiquetaSeccion) chips.push({ k:"sec", t:etiquetaSeccion, quitar:() => setSeccion("") });
  if (mascota) chips.push({ k:"masc", t: mascota === "perro" ? "Perros" : "Gatos", quitar:() => setMascota(null) });
  if (precioMin !== null || precioMax !== null) chips.push({ k:"precio", t:`Precio ${precioMin !== null ? "desde " + money(precioMin) : ""}${precioMin !== null && precioMax !== null ? " " : ""}${precioMax !== null ? "hasta " + money(precioMax) : ""}`, quitar:() => { setPrecioMin(null); setPrecioMax(null); } });
  const hayFiltros = chips.length > 0;
  const limpiarTodo = () => { setQ(""); setCat("Todas"); setSeccion(""); setMascota(null); setPrecioMin(null); setPrecioMax(null); };

  const agregar = (p:Prod) => { setCart((c) => (c[p.id_producto] !== undefined ? c : { ...c, [p.id_producto]: "1" })); setAbierto(true); setMsg(null); setPedidoHecho(false); setRecien(p.id_producto); };
  // Varios productos de una vez (repetir pedido, reposición). Los que ya no se venden en la web quedan afuera.
  const agregarVarios = (items: Item[]) => {
    const ok = items.filter((i) => productos.some((p) => p.id_producto === i.id_producto && p.precio_publico != null));
    const faltan = items.length - ok.length;
    setCart((c) => { const n = { ...c }; for (const i of ok) n[i.id_producto] = String(i.cantidad); return n; });
    setAbierto(true); setPedidoHecho(false);
    setMsg(faltan ? { ok:false, t: faltan === 1 ? "1 producto ya no está disponible." : `${faltan} productos ya no están disponibles.` } : null);
  };
  const quitar = (id:number) => setCart((c) => { const n = { ...c }; delete n[id]; return n; });

  // Asistente: aplica sus respuestas a los mismos filtros y baja a la grilla.
  const cerrarAsistente = () => {
    setAsistente(false);
    try { localStorage.setItem(CLAVE_ASISTENTE, "1"); } catch {}
  };
  const aplicarAsistente = (r: Respuesta) => {
    setCat("Todas"); setQ("");
    setMascota(r.mascota); setSeccion(r.seccion);
    setPrecioMin(r.precioMin); setPrecioMax(r.precioMax);
    cerrarAsistente();
    setTimeout(() => document.getElementById("catalogo")?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
  };
  const abrirAsistente = () => {
    setMenuMovil(false);
    setAsistente(true);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  async function confirmar() {
    const items = lineas.map((p) => ({ id_producto: p.id_producto, cantidad: num(cart[p.id_producto]) }));
    if (items.some((i) => !(i.cantidad > 0))) return setMsg({ ok:false, t:"Revisá las cantidades." });
    if (!medioElegido) return setMsg({ ok:false, t:"No hay medios de pago disponibles." });
    if (!logueado && (!nombre.trim() || !telefono.trim())) return setMsg({ ok:false, t:"Completá tu nombre y WhatsApp para hacer el pedido." });
    setEnv(true); setMsg(null);

    try {
      // 1. Crear pedido en BD
      const res = await fetch("/api/ventas/crear", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: items.map(i => ({
            id_producto: i.id_producto,
            cantidad: i.cantidad,
            precio_unitario: precioDe(lineas.find(p => p.id_producto === i.id_producto)!),
          })),
          medio_pago: Number(medioElegido),
          notas: nota || null,
          codigo_ref: leerRef(),
          nombre: logueado ? null : nombre.trim(),
          telefono: logueado ? null : telefono.trim(),
        }),
      }).then(r => r.json());

      if (res.error) {
        setEnv(false);
        return setMsg({ ok:false, t: res.error });
      }

      const nombreMedio = medios.find(m => m.id_medio === Number(medioElegido))?.nombre || "el medio elegido";

      // 2. Si es Mercado Pago, redirigir a checkout
      if (nombreMedio.toLowerCase().includes("mercado")) {
        const mpRes = await fetch("/api/mp/preferencia", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id_venta: res.id_venta }),
        }).then(r => r.json());

        if (!mpRes.url) {
          setEnv(false);
          return setMsg({ ok:false, t: mpRes.error || "No pudimos iniciar el pago. Probá de nuevo o elegí otro medio." });
        }
        window.location.assign(mpRes.url);
        return;
      }

      // 3. Otros medios: mostrar confirmación
      const siguiente = logueado
        ? `Pagás con ${nombreMedio.toLowerCase()} al retirar o recibir. Podés seguirlo en "Mis pedidos".`
        : "Te contactamos por WhatsApp para coordinar pago y entrega.";
      setMsg({ ok:true, t:`¡Pedido #${res.id_venta} recibido! ${siguiente}` });
      setCart({});
      setPedidoHecho(true);
    } catch (e) {
      console.error(e);
      setMsg({ ok:false, t:"No pudimos conectar con la tienda. Revisá tu conexión y probá de nuevo." });
    }
    setEnv(false);
  }

  const campo = "w-full rounded-lg border border-line bg-panel px-3 py-2.5 text-sm outline-none focus:border-accent";
  return (
    <>
      {/* Buscador y precio en una sola línea: el precio queda al lado del buscador; en el celular baja de renglón. */}
      <div className="mb-4 flex flex-wrap items-center gap-2 sm:gap-3">
        <label className="relative block min-w-0 basis-full sm:flex-1 sm:basis-auto">
          <span className="sr-only">Buscar productos</span>
          <svg aria-hidden viewBox="0 0 24 24" className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="7" /><path d="m21 21-4.3-4.3" /></svg>
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar por nombre, marca o categoría"
            className="h-10 w-full rounded-full border border-line bg-panel pl-10 pr-4 text-sm outline-none transition-colors focus:border-accent"
          />
        </label>
        <div className="flex shrink-0 items-center gap-1.5 text-sm">
          <span className="pr-1 text-xs font-semibold uppercase tracking-wide text-muted">Precio:</span>
          <input type="number" min="0" step="100" placeholder="Mín" aria-label="Precio mínimo"
            value={precioMin ?? ""} onChange={(e) => setPrecioMin(e.target.value ? Number(e.target.value) : null)}
            className="h-10 w-20 rounded-full border border-line bg-panel px-3 text-sm outline-none transition-colors focus:border-accent" />
          <span className="text-muted">-</span>
          <input type="number" min="0" step="100" placeholder="Máx" aria-label="Precio máximo"
            value={precioMax ?? ""} onChange={(e) => setPrecioMax(e.target.value ? Number(e.target.value) : null)}
            className="h-10 w-20 rounded-full border border-line bg-panel px-3 text-sm outline-none transition-colors focus:border-accent" />
          {(precioMin !== null || precioMax !== null) && (
            <button type="button" onClick={() => { setPrecioMin(null); setPrecioMax(null); }} className="px-1 text-xs font-medium text-accent hover:underline">Limpiar</button>
          )}
        </div>
      </div>
      {asistente && <Asistente onAplicar={aplicarAsistente} onSaltar={cerrarAsistente} />}
      {logueado && <ResumenCliente onAgregar={agregarVarios} premioPct={descuento?.motivo === "premio" ? descuento.pct : 0} />}
      <div className="mb-4 flex items-center justify-between gap-3">
        <button type="button" onClick={() => setMenuMovil(true)} aria-expanded={menuMovil}
          className="flex shrink-0 items-center gap-2 rounded-lg border border-line px-3 py-2 text-sm hover:bg-hover lg:hidden">
          <Menu size={16} aria-hidden />Categorías
        </button>
      </div>

      {msg?.ok && !abierto && <p className="mb-4 rounded-lg border border-line bg-panel p-3 text-sm">{msg.t}</p>}
      {pedidoHecho && !abierto && <div className="mb-4"><CompartirReferido origen="compartir_compra" titulo="¡Gracias por tu compra! ¿Conocés a alguien con mascota?" /></div>}

      <div className="lg:flex lg:items-start lg:gap-6">
        <PanelLateral seccion={seccion} onSeccion={setSeccion} conteos={conteosSeccion}
          abiertoMovil={menuMovil} onCerrarMovil={() => setMenuMovil(false)} onAsistente={abrirAsistente} />
        <div id="catalogo" className="min-w-0 flex-1 scroll-mt-6">
      {hayFiltros && (
        <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
          {chips.map((c) => (
            <button key={c.k} type="button" onClick={c.quitar} aria-label={`Quitar filtro ${c.t}`}
              className="dtup-pop inline-flex items-center gap-1 rounded-full border border-accent/50 bg-accent/10 px-3 py-1 text-xs hover:bg-accent/20">
              {c.t}<X size={12} aria-hidden />
            </button>
          ))}
          <button type="button" onClick={limpiarTodo} className="text-xs text-accent hover:underline">Quitar todos los filtros</button>
        </div>
      )}
      {visibles.length === 0 ? (
        <div className="dtup-aparecer mt-16 flex flex-col items-center gap-2 text-center text-muted">
          <CargaTienda imagen={carga.imagen} animacion={carga.animacion} className="h-20" />
          <p>{productos.length === 0 ? "Todavía no hay productos publicados." : "Olfateamos todo y no encontramos productos con esos filtros."}</p>
          {hayFiltros && <button type="button" onClick={limpiarTodo} className="mt-2 rounded-lg border border-accent px-4 py-2 text-sm font-semibold text-accent hover:bg-accent hover:text-accent-fg">Quitar filtros</button>}
        </div>
      ) : (
        // key: al cambiar un filtro (no al tipear en el buscador) la grilla se arma de nuevo y las tarjetas entran escalonadas; las de más abajo, al llegar con el scroll.
        <div key={`${cat}|${seccion}|${mascota}|${precioMin}|${precioMax}`} className="grid grid-cols-2 gap-2 sm:gap-3 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {mostrados.map((p, i) => (
            <article key={p.id_producto} className={`group flex flex-col rounded-xl border border-line bg-panel p-2 transition-shadow duration-200 hover:shadow-lg sm:p-3 ${i < 12 ? "dtup-aparecer" : "dtup-revelar"}`}
              style={i < 12 ? { animationDelay: `${i * 35}ms` } : undefined}>
              <Foto url={p.imagen_url} alt={p.nombre} />
              <div className="flex items-start justify-between gap-2">
                <p className="min-w-0 truncate pt-0.5 text-[11px] font-medium uppercase tracking-wide text-muted">{p.categoria}{p.marca ? ` · ${p.marca}` : ""}</p>
                {/* Formato de venta: badge chico, fuera del precio. */}
                {p.es_fraccion && <span className="shrink-0 rounded-full bg-hover px-2 py-0.5 text-[11px] font-semibold text-muted">{p.tipo_fraccion ? `Por ${p.tipo_fraccion}` : "Fraccionado"}</span>}
              </div>
              <h2 className="mt-1 line-clamp-2 text-sm font-semibold leading-snug sm:text-base">{p.nombre}</h2>
              {/* mt-auto: el precio y el botón quedan alineados abajo aunque el nombre tenga una o dos líneas. */}
              <div className="mt-auto pt-3">
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  {p.precio_oferta != null
                    ? <><span className="text-lg font-bold tabular-nums text-accent">{money(Number(p.precio_oferta))}</span><span className="text-xs tabular-nums text-muted line-through">{money(Number(p.precio_publico ?? 0))}</span></>
                    : <span className="text-lg font-bold tabular-nums">{p.precio_publico != null ? money(Number(p.precio_publico)) : <span className="text-sm font-medium text-muted">Consultar</span>}</span>}
                </div>
                {p.es_fraccion && p.tipo_fraccion && p.precio_publico != null && <p className="mt-0.5 text-xs text-muted">{money(precioDe(p))} por {p.tipo_fraccion}</p>}
                <button onClick={() => agregar(p)} disabled={p.precio_publico == null}
                  className={`mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-full bg-accent py-2 text-sm font-semibold text-accent-fg transition-transform hover:-translate-y-0.5 active:scale-95 disabled:opacity-40 ${recien === p.id_producto ? "dtup-pop" : ""}`}>
                  {recien === p.id_producto ? "✓ Agregado" : <><Plus size={16} strokeWidth={2.5} aria-hidden />Agregar</>}
                </button>
              </div>
              {hijosDe.get(p.id_producto) && (
                <div className="mt-3 space-y-2 rounded-lg border border-line bg-panel p-2">
                  <p className="text-xs font-semibold text-muted">Fraccionados</p>
                  {/* Presentaciones de menor a mayor (1 kg, 3 kg, 5 kg) y al final el producto entero. Precio = total de esa presentación. */}
                  {[...hijosDe.get(p.id_producto)!].sort((a, b) => Number(a.cantidad_fraccion) - Number(b.cantidad_fraccion)).map((h) => (
                    <div key={h.id_producto} className="flex items-center justify-between gap-2 text-xs">
                      <span className="min-w-0 truncate">{etiquetaPresentacion(h)}</span>
                      <span className="flex shrink-0 items-center gap-2">
                        <span className="text-muted">{h.precio_publico != null ? money(precioDe(h)) : "Consultar"}</span>
                        {h.precio_publico != null && (
                          <button type="button" onClick={() => agregar(h)} aria-label={`Agregar ${etiquetaPresentacion(h)} al carrito`}
                            className="rounded-md bg-accent px-2 py-0.5 font-semibold text-accent-fg">{cart[h.id_producto] !== undefined ? "✓" : "+"}</button>
                        )}
                      </span>
                    </div>
                  ))}
                </div>
              )}
              {p.precio_oferta != null && <BotonCompartirOferta id_producto={p.id_producto} nombre={p.nombre} precio={money(Number(p.precio_oferta))} className="mt-2 border-line hover:bg-hover" />}
            </article>
          ))}
        </div>
      )}
      {hayMas && <div ref={centinela} aria-hidden className="h-8" />}

      {abierto && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/50" onClick={() => setAbierto(false)}>
          <aside className="dtup-deslizar-der flex h-full w-full max-w-md flex-col border-l border-line bg-bg p-4" onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between"><h2 className="text-lg font-bold">Tu pedido</h2><button aria-label="Cerrar" onClick={() => setAbierto(false)}><X size={20} /></button></div>
            <div className="flex-1 space-y-2 overflow-y-auto">
              {msg?.ok && <p className="rounded-lg border border-line bg-panel p-3 text-sm">{msg.t}</p>}
              {pedidoHecho && <CompartirReferido origen="compartir_compra" titulo="¡Gracias por tu compra! ¿Conocés a alguien con mascota?" />}
              {msg && !msg.ok && lineas.length === 0 && <p className="text-sm text-accent">{msg.t}</p>}
              {lineas.length === 0 && !msg?.ok && <p className="py-10 text-center text-sm text-muted">Tu carrito está vacío.</p>}
              {lineas.map((p) => (
                <div key={p.id_producto} className="flex items-center gap-2 rounded-lg border border-line bg-panel p-3">
                  <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{p.nombre}</p><p className="text-xs text-muted">{money(precioDe(p))}{p.es_fraccion ? ` por ${p.tipo_fraccion ?? "unidad"}` : " c/u"}</p></div>
                  <input inputMode="decimal" value={cart[p.id_producto]} onChange={(e) => setCart((c) => ({ ...c, [p.id_producto]: e.target.value }))} className="w-20 rounded-lg border border-line bg-bg px-2 py-1.5 text-right text-sm" aria-label="Cantidad" />
                  <p className="w-24 text-right text-sm font-semibold">{money(precioDe(p) * num(cart[p.id_producto]))}</p>
                  <button aria-label="Quitar" onClick={() => quitar(p.id_producto)} className="text-muted hover:text-accent"><Trash2 size={16} /></button>
                </div>
              ))}
            </div>
            {lineas.length > 0 && (
              <div className="space-y-3 border-t border-line pt-3">
                {montoDescuento > 0 && <>
                  <div className="flex justify-between text-sm"><span className="text-muted">Subtotal</span><span>{money(subtotal)}</span></div>
                  <div className="flex justify-between text-sm text-accent"><span>{descuento?.motivo === "premio" ? "Premio por recomendar" : "Bienvenida por recomendación"} ({descuento?.pct}%)</span><span>−{money(montoDescuento)}</span></div>
                </>}
                <div className="flex items-baseline justify-between"><span className="text-muted">Total</span><span className="text-2xl font-bold">{money(total)}</span></div>
                {!logueado && (
                  <>
                    <input value={nombre} onChange={(e) => setNombre(e.target.value)} autoComplete="name" placeholder="Tu nombre" className={campo} />
                    <input value={telefono} onChange={(e) => setTelefono(e.target.value)} autoComplete="tel" inputMode="tel" placeholder="Tu WhatsApp" className={campo} />
                    <p className="text-xs text-muted">Te contactamos por WhatsApp para coordinar pago y entrega.</p>
                  </>
                )}
                <select value={medioElegido} onChange={(e) => setMedio(e.target.value)} className={campo}>{mediosVisibles.map((m) => <option key={m.id_medio} value={m.id_medio}>{m.nombre}</option>)}</select>
                <textarea value={nota} onChange={(e) => setNota(e.target.value)} rows={2} placeholder="Retiro en el local o envío (indicá dirección) y cualquier aclaración" className={campo} />
                {msg && !msg.ok && <p role="alert" className="text-sm text-accent">{msg.t}</p>}
                <button onClick={confirmar} disabled={env} className="w-full rounded-lg bg-accent py-3 text-sm font-semibold text-accent-fg disabled:opacity-50">{env ? "Enviando..." : "Confirmar pedido"}</button>
                {!logueado && <Link href="/login" className="block text-center text-xs text-muted hover:text-accent">¿Ya tenés cuenta? Ingresá</Link>}
              </div>
            )}
          </aside>
        </div>
      )}
        </div>
      </div>
    </>
  );
}
