import Link from "next/link";
import { supabaseServer } from "@/lib/supabase/server";
import Acciones from "./acciones";
import Envio from "./envio";
const money = (n:number) => Number(n).toLocaleString("es-AR", { style:"currency", currency:"ARS", maximumFractionDigits:2 });
const ESTADOS: Record<string,string> = { PENDIENTE:"Pendiente", PAGADA:"Pagado", ENTREGADA:"Entregado", ANULADA:"Anulado" };
type Item = { id_venta:number; nombre:string; cantidad:number; importe_total:number };
type Ped = { id_venta:number; fecha_venta:string; estado:string; total:number; costo_envio:number; nota_pedido:string|null; clientes:{ nombre:string; email:string|null; telefono:string|null }|null; medios_pago:{ nombre:string }|null };
export default async function Pedidos() {
  const sb = await supabaseServer();
  const [v, it] = await Promise.all([
    sb.from("ventas").select("id_venta,fecha_venta,estado,total,costo_envio,nota_pedido,clientes(nombre,email,telefono),medios_pago!id_medio_pedido(nombre)").eq("canal", "WEB").order("id_venta", { ascending: false }).limit(100),
    sb.from("pedido_items").select("*"),
  ]);
  const items = (it.data ?? []) as Item[];
  const peds = (v.data ?? []) as unknown as Ped[];
  return (
    <div>
      <h1 className="mb-4 text-xl font-bold">Pedidos web</h1>
      {v.error && <p className="text-accent">{v.error.message}</p>}
      <div className="grid gap-3 xl:grid-cols-2">
        {peds.length === 0 && <p className="text-muted">Todavía no hay pedidos.</p>}
        {peds.map((p) => (
          <article key={p.id_venta} className="rounded-xl border border-line bg-panel p-4">
            <div className="flex items-center justify-between"><p className="font-semibold">#{p.id_venta} · {p.clientes?.nombre ?? "Cliente"}</p><span className={`text-sm font-semibold ${p.estado === "PENDIENTE" ? "text-accent" : ""}`}>{ESTADOS[p.estado] ?? p.estado}</span></div>
            <p className="text-xs text-muted">{new Date(p.fecha_venta).toLocaleString("es-AR")} · {p.medios_pago?.nombre ?? "Sin medio"}{p.clientes?.email ? ` · ${p.clientes.email}` : ""}</p>
            <ul className="mt-2 space-y-1 text-sm">{items.filter((i) => i.id_venta === p.id_venta).map((i, k) => <li key={k} className="flex justify-between"><span>{Number(i.cantidad)} × {i.nombre}</span><span className="text-muted">{money(i.importe_total)}</span></li>)}</ul>
            {p.nota_pedido && <p className="mt-2 rounded-md bg-hover p-2 text-xs">{p.nota_pedido}</p>}
            <p className="mt-2 text-right font-bold">{money(p.total)}</p>
            <Envio id={p.id_venta} actual={Number(p.costo_envio ?? 0)} />
            <Acciones id={p.id_venta} estado={p.estado} />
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
