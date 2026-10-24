import Link from "next/link";
import { usuarioActual } from "@/lib/supabase/server";
import { puede } from "@/lib/permisos";
import Chat from "./chat";

// Agente del administrador y del vendedor (solo ve sus secciones habilitadas): resume qué requiere atención hoy. Solo lectura, sin IA externa ni costo por uso.
export const dynamic = "force-dynamic";

export default async function Asistente() {
  const { sb, rol, permisos } = await usuarioActual();
  const admin = rol === "administrador";
  const ok = (k: Parameters<typeof puede>[2]) => puede(rol, permisos, k);
  const none = Promise.resolve({ count: 0 });
  const cnt = (q: PromiseLike<{ count: number | null }>) => q.then((r) => r.count ?? 0);
  const [pedidos, propuestas, inactivos, sinCosto, ofertasVencidas, bajoStock, negativos] = await Promise.all([
    cnt(!ok("pedidos") ? none : sb.from("ventas").select("*", { count: "exact", head: true }).eq("canal", "WEB").eq("estado", "PENDIENTE")),
    cnt(!ok("propuestas") ? none : sb.from("propuestas_compra").select("*", { count: "exact", head: true }).eq("estado", "PENDIENTE")),
    cnt(!ok("productos") ? none : sb.from("productos").select("*", { count: "exact", head: true }).eq("estado", "INACTIVO")),
    cnt(!(admin || permisos.includes("productos.costos")) ? none : sb.from("productos").select("*", { count: "exact", head: true }).eq("estado", "ACTIVO").eq("precio_referencia", true)),
    cnt(!ok("ofertas") ? none : sb.from("ofertas").select("*", { count: "exact", head: true }).eq("activa", true).lt("hasta", new Date().toISOString())),
    !ok("stock") ? Promise.resolve([] as { id_producto: number; nombre: string; stock_actual: number; stock_minimo: number }[]) : sb.from("productos").select("id_producto,nombre,stock_actual,stock_minimo").eq("estado", "ACTIVO").gt("stock_minimo", 0).limit(500)
      .then((r) => (r.data ?? []).filter((p) => Number(p.stock_actual) <= Number(p.stock_minimo))),
    cnt(!ok("stock") ? none : sb.from("productos").select("*", { count: "exact", head: true }).lt("stock_actual", 0)),
  ]);
  const tareas = [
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
      <h1 className="text-xl font-bold">{admin ? "Asistente del administrador" : "Asistente del vendedor"}</h1>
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
