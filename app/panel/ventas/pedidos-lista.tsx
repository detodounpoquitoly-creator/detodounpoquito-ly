import Link from "next/link";
import { supabaseServer } from "@/lib/supabase/server";
import Acciones from "./acciones";
import Envio from "./envio";
import Registro from "./registro";

const money = (n: number) => Number(n).toLocaleString("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 2 });
const ESTADOS: Record<string, string> = { PENDIENTE: "Pendiente", PAGADA: "Pagado", ENTREGADA: "Entregado", ANULADA: "Anulado" };
// Columnas reales: ventas.fecha_venta, ventas.nota_pedido (no hay created_at, direccion ni notas).
// items_venta no tiene nombre: sale del join con productos (FK items_venta.id_producto).
type Item = { id_venta: number; cantidad: number; importe_total: number; productos: { nombre: string } | null };
type Ped = { id_venta: number; fecha_venta: string; estado: string; total: number; nota_pedido: string | null; costo_envio: number; clientes: { nombre: string } | null };

// Pedidos web activos (registro = false) o los que se movieron al registro (registro = true).
export default async function PedidosLista({ registro }: { registro: boolean }) {
  const sb = await supabaseServer();
  const [v, enRegistro] = await Promise.all([
    sb.from("ventas").select("id_venta,fecha_venta,estado,total,nota_pedido,costo_envio,clientes(nombre)")
      .eq("canal", "WEB").eq("en_registro", registro).order("id_venta", { ascending: false }).limit(100),
    sb.from("ventas").select("id_venta", { count: "exact", head: true }).eq("canal", "WEB").eq("en_registro", true),
  ]);
  const peds = (v.data ?? []) as unknown as Ped[];
  const ids = peds.map((p) => p.id_venta);
  const it = ids.length
    ? await sb.from("items_venta").select("id_venta,cantidad,importe_total,productos(nombre)").in("id_venta", ids)
    : { data: [] as unknown[] };
  const items = (it.data ?? []) as unknown as Item[];
  const cantRegistro = enRegistro.count ?? 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted">
          {registro ? `${peds.length} en el registro` : `${peds.length} pedidos activos`}
        </p>
        {registro
          ? <Link href="/panel/ventas?tab=pedidos" className="rounded-md border border-line px-3 py-1.5 text-sm hover:bg-hover">← Volver a pedidos web</Link>
          : <Link href="/panel/ventas?tab=registro" className="rounded-md border border-line px-3 py-1.5 text-sm hover:bg-hover">Ir al registro ({cantRegistro})</Link>}
      </div>
      {v.error && <p className="text-accent">{v.error.message}</p>}
      <div className="grid gap-3 xl:grid-cols-2">
        {peds.length === 0 && (
          <p className="text-muted">{registro ? "Todavía no movieron pedidos al registro." : "Todavía no hay pedidos activos."}</p>
        )}
        {peds.map((p: Ped) => (
          <article key={p.id_venta} className="rounded-xl border border-line bg-panel p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="font-semibold">#{p.id_venta} · {p.clientes?.nombre ?? "Consumidor final"}</p>
              <span className={`text-sm font-semibold ${p.estado === "PENDIENTE" ? "text-accent" : ""}`}>{ESTADOS[p.estado] ?? p.estado}</span>
            </div>
            <p className="text-xs text-muted">{new Date(p.fecha_venta).toLocaleString("es-AR")}</p>
            <ul className="mt-2 space-y-1 text-sm">
              {items.filter((i: Item) => i.id_venta === p.id_venta).map((i: Item, k: number) => (
                <li key={k} className="flex justify-between gap-2"><span>{Number(i.cantidad)} × {i.productos?.nombre ?? "Producto"}</span><span className="text-muted">{money(i.importe_total)}</span></li>
              ))}
            </ul>
            {p.nota_pedido && <p className="mt-2 rounded-md bg-hover p-2 text-xs">{p.nota_pedido}</p>}
            <p className="mt-2 text-right font-bold">{money(p.total)}</p>
            <Envio id={p.id_venta} actual={Number(p.costo_envio ?? 0)} />
            <Acciones id={p.id_venta} estado={p.estado} />
            <Registro id={p.id_venta} estado={p.estado} enRegistro={registro} />
            <div className="mt-2 flex gap-4 text-sm">
              <Link href={`/ticket/${p.id_venta}`} target="_blank" className="underline hover:text-accent">Ticket</Link>
              <Link href={`/ticket/${p.id_venta}?tipo=envio`} target="_blank" className="underline hover:text-accent">Ticket de envío</Link>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
