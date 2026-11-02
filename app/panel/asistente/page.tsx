import Link from "next/link";
import { usuarioActual } from "@/lib/supabase/server";
import { puede } from "@/lib/permisos";
import { traerTodo } from "@/lib/supabase/todo";
import { difiereDeLista, precioARevisar, type MargenCategoria } from "@/lib/reglas-precios";

// Productos cuyo costo actual difiere del último precio de lista guardado.
async function contarCostoDistintoDeLista(sb: Awaited<ReturnType<typeof usuarioActual>>["sb"]) {
  const [h, pr] = await Promise.all([
    traerTodo((a, b) => sb.from("historial_costos_producto").select("id_historial,id_producto,precio_unitario,fecha_documento").eq("tipo_fuente", "lista").order("fecha_documento", { ascending: false }).order("id_historial", { ascending: false }).range(a, b)),
    traerTodo((a, b) => sb.from("precios").select("id_producto,costo_unitario").order("id_producto").range(a, b)),
  ]);
  const lista = new Map<number, number>(); for (const x of h.data ?? []) if (!lista.has(x.id_producto)) lista.set(x.id_producto, Number(x.precio_unitario));
  return (pr.data ?? []).filter((x) => difiereDeLista(Number(x.costo_unitario), lista.get(x.id_producto))).length;
}

// Productos con precio por debajo del costo con impuestos o del sugerido (lib/reglas-precios.ts).
async function contarPrecioARevisar(sb: Awaited<ReturnType<typeof usuarioActual>>["sb"]) {
  const [p, pr, m] = await Promise.all([
    traerTodo((a, b) => sb.from("productos").select("id_producto,categoria,tipo_fraccion,cantidad_fraccion,id_producto_padre,tiene_iva,percepcion_pct,retencion_pct").eq("estado", "ACTIVO").order("id_producto").range(a, b)),
    traerTodo((a, b) => sb.from("precios").select("id_producto,costo_unitario,precio_publico").order("id_producto").range(a, b)),
    sb.from("margenes_categoria").select("categoria,presentacion,margen"),
  ]);
  const margenes = (m.data ?? []).map((x) => ({ ...x, margen: Number(x.margen) })) as MargenCategoria[];
  const precios = new Map((pr.data ?? []).map((x) => [x.id_producto, x]));
  return (p.data ?? []).filter((x) => {
    const q = precios.get(x.id_producto);
    return q && precioARevisar(margenes, { ...x, percepcion_pct: Number(x.percepcion_pct), retencion_pct: Number(x.retencion_pct), cantidad_fraccion: x.cantidad_fraccion == null ? null : Number(x.cantidad_fraccion), costo_unitario: Number(q.costo_unitario), precio_publico: Number(q.precio_publico) });
  }).length;
}
import Chat from "./chat";
import Microfono from "./microfono";
import Escaner from "./escaner";

// Agente del administrador y del vendedor (solo ve sus secciones habilitadas): resume qué requiere atención hoy. Solo lectura, sin IA externa ni costo por uso.
export const dynamic = "force-dynamic";

export default async function Asistente() {
  const { sb, rol, permisos } = await usuarioActual();
  const admin = rol === "administrador";
  const ok = (k: Parameters<typeof puede>[2]) => puede(rol, permisos, k);
  const none = Promise.resolve({ count: 0 });
  const cnt = (q: PromiseLike<{ count: number | null }>) => q.then((r) => r.count ?? 0);
  const verCostos = admin || permisos.includes("productos.costos");
  const [pedidos, propuestas, inactivos, sinCosto, ofertasVencidas, bajoStock, negativos, aRevisar, distintoLista, costoBajo] = await Promise.all([
    cnt(!ok("pedidos") ? none : sb.from("ventas").select("*", { count: "exact", head: true }).eq("canal", "WEB").eq("estado", "PENDIENTE")),
    cnt(!ok("propuestas") ? none : sb.from("propuestas_compra").select("*", { count: "exact", head: true }).eq("estado", "PENDIENTE")),
    cnt(!ok("productos") ? none : sb.from("productos").select("*", { count: "exact", head: true }).eq("estado", "INACTIVO")),
    cnt(!(admin || permisos.includes("productos.costos")) ? none : sb.from("productos").select("*", { count: "exact", head: true }).eq("estado", "ACTIVO").eq("precio_referencia", true)),
    cnt(!ok("ofertas") ? none : sb.from("ofertas").select("*", { count: "exact", head: true }).eq("activa", true).lt("hasta", new Date().toISOString())),
    !ok("stock") ? Promise.resolve([] as { id_producto: number; nombre: string; stock_actual: number; stock_minimo: number }[]) : sb.from("productos").select("id_producto,nombre,stock_actual,stock_minimo").eq("estado", "ACTIVO").gt("stock_minimo", 0).limit(500)
      .then((r) => (r.data ?? []).filter((p) => Number(p.stock_actual) <= Number(p.stock_minimo))),
    cnt(!ok("stock") ? none : sb.from("productos").select("*", { count: "exact", head: true }).lt("stock_actual", 0)),
    verCostos ? contarPrecioARevisar(sb) : Promise.resolve(0),
    verCostos ? contarCostoDistintoDeLista(sb) : Promise.resolve(0),
    cnt(!verCostos ? none : sb.from("v_costos_bajaron").select("*", { count: "exact", head: true })),
  ]);
  const tareas = [
    { n: aRevisar, t: "productos con el precio por debajo del costo o del sugerido (subió el costo): revisar precio", href: "/panel/productos?filtro=revisar" },
    { n: costoBajo, t: "productos con un comprobante o lista más barato que el costo actual: confirmar baja, oferta o error", href: "/panel/productos?filtro=bajo" },
    { n: distintoLista, t: "productos con costo distinto al de la última lista del proveedor: controlar", href: "/panel/productos?filtro=lista" },
    { n: pedidos, t: "pedidos web pendientes de pago o gestión", href: "/panel/pedidos" },
    { n: bajoStock.length, t: "productos en o bajo el stock mínimo", href: "/panel/productos?filtro=stockbajo" },
    { n: negativos, t: "productos con stock negativo (se vendió sin stock: revisar o ingresar mercadería)", href: "/panel/productos?filtro=negativo" },
    { n: propuestas, t: "propuestas de compra por revisar", href: "/panel/propuestas" },
    { n: sinCosto, t: "productos activos con precio de referencia (falta cargar costo real)", href: "/panel/productos" },
    { n: ofertasVencidas, t: "ofertas vencidas todavía activas", href: "/panel/ofertas" },
    { n: inactivos, t: "productos inactivos por revisar y activar", href: "/panel/productos" },
  ].filter((x) => x.n > 0);
  return (
    <div className="max-w-2xl space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-xl font-bold">{admin ? "Asistente del administrador" : "Asistente del vendedor"}</h1>
        {admin && <Link href="/panel/asistente/entrenamiento" className="text-sm font-semibold text-accent underline">Entrenamiento</Link>}
      </div>
      <Microfono />
      <Escaner />
      {tareas.length === 0 ? <p className="text-muted">Todo al día, no hay pendientes.</p> : (
        <ul className="space-y-2">
          {tareas.map((x) => (
            <li key={x.t}><Link href={x.href} className="flex items-center gap-3 rounded-lg border border-line px-4 py-3 text-sm hover:bg-hover"><b className="text-accent text-lg">{x.n}</b><span>{x.t}</span></Link></li>
          ))}
        </ul>
      )}
      {bajoStock.length > 0 && (
        <div><h2 className="mb-2 font-semibold">Stock bajo</h2>
          <ul className="space-y-1 text-sm">{bajoStock.slice(0, 15).map((p) => <li key={p.id_producto}>{p.nombre}: {Number(p.stock_actual)} (mín. {Number(p.stock_minimo)})</li>)}</ul>
        </div>
      )}
      {admin && <Chat />}
    </div>
  );
}
