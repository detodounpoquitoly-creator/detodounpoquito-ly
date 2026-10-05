import Link from "next/link";
import { redirect } from "next/navigation";
import { usuarioActual } from "@/lib/supabase/server";
import ThemeToggle from "@/components/theme-toggle";
import BotonPagar from "@/components/boton-pagar";
const money = (n:number) => Number(n).toLocaleString("es-AR", { style:"currency", currency:"ARS", maximumFractionDigits:2 });
const ESTADOS: Record<string,string> = { PENDIENTE:"Pendiente", PAGADA:"Pagado", ENTREGADA:"Entregado", ANULADA:"Anulado" };
type Item = { id_venta:number; nombre:string; cantidad:number; importe_total:number };
export default async function MisPedidos({ searchParams }: { searchParams: Promise<{ pago?: string }> }) {
  const { pago } = await searchParams;
  const { sb, user } = await usuarioActual();
  if (!user) redirect("/login");
  const [v, it] = await Promise.all([
    sb.from("ventas").select("id_venta,fecha_venta,estado,total,nota_pedido,medios_pago!id_medio_pedido(nombre)").eq("canal", "WEB").order("id_venta", { ascending: false }),
    sb.from("pedido_items").select("*"),
  ]);
  const items = (it.data ?? []) as Item[];
  return (
    <div className="mx-auto max-w-3xl px-4 pb-16">
      <header className="flex items-center justify-between py-5">
        <Link href="/" className="text-lg font-bold">De Todo Un <span className="text-accent">Poquito</span></Link><ThemeToggle />
      </header>
      <h1 className="mb-4 text-xl font-bold">Mis pedidos</h1>
      {pago === "ok" && <p className="mb-3 rounded-lg border border-line bg-panel p-3 text-sm">¡Gracias! Estamos confirmando tu pago, en unos segundos se actualiza el estado del pedido.</p>}
      {pago === "pendiente" && <p className="mb-3 rounded-lg border border-line bg-panel p-3 text-sm">Tu pago quedó pendiente. Cuando se acredite, el pedido se marca como pagado.</p>}
      {pago === "error" && <p className="mb-3 rounded-lg border border-line bg-panel p-3 text-sm text-accent">El pago no se completó. Podés intentar de nuevo desde el pedido.</p>}
      <div className="space-y-3">
        {(v.data ?? []).length === 0 && <p className="text-muted">Todavía no hiciste pedidos.</p>}
        {(v.data ?? []).map((p) => (
          <article key={p.id_venta} className="rounded-xl border border-line bg-panel p-4">
            <div className="flex items-center justify-between"><p className="font-semibold">Pedido #{p.id_venta}</p><span className={`text-sm font-semibold ${p.estado === "ANULADA" ? "text-accent" : ""}`}>{ESTADOS[p.estado] ?? p.estado}</span></div>
            <p className="text-xs text-muted">{new Date(p.fecha_venta).toLocaleString("es-AR")}</p>
            <ul className="mt-2 space-y-1 text-sm">{items.filter((i) => i.id_venta === p.id_venta).map((i, k) => <li key={k} className="flex justify-between"><span>{Number(i.cantidad)} × {i.nombre}</span><span className="text-muted">{money(i.importe_total)}</span></li>)}</ul>
            {p.nota_pedido && <p className="mt-2 text-xs text-muted">Nota: {p.nota_pedido}</p>}
            <p className="mt-2 text-right font-bold">{money(p.total)}</p>
            <Link href={`/ticket/${p.id_venta}`} target="_blank" className="mt-1 inline-block text-sm underline hover:text-accent">Ver / imprimir ticket</Link>
            {p.estado === "PENDIENTE" && ((p as any).medios_pago?.nombre ?? "").toLowerCase().includes("mercado") && <BotonPagar id={p.id_venta} />}
          </article>
        ))}
      </div>
    </div>
  );
}
