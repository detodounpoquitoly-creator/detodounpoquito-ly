import { supabaseCatalogo } from "@/lib/supabase/publico";
import Link from "next/link";
import { redirect } from "next/navigation";
import { usuarioActual } from "@/lib/supabase/server";
import ThemeToggle from "@/components/theme-toggle";
import BotonPagar from "@/components/boton-pagar";
import BotonRepetir from "@/components/crecimiento/BotonRepetir";
import PieTienda from "@/components/legal/pie-tienda";
import CompartirReferido from "@/components/crecimiento/CompartirReferido";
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
  const lista = v.data ?? [];
  // Con id_producto, para "Repetir pedido" (la vista pedido_items no lo trae). RLS: solo los pedidos propios.
  const { data: iv } = lista.length
    ? await sb.from("items_venta").select("id_venta,id_producto,cantidad").in("id_venta", lista.map((p) => p.id_venta))
    : { data: [] };
  const paraRepetir = (id: number) => (iv ?? []).filter((i) => i.id_venta === id).map((i) => ({ id_producto: i.id_producto as number, cantidad: Number(i.cantidad) }));
  const nPend = lista.filter((p) => p.estado === "PENDIENTE").length;
  const nPag = lista.filter((p) => p.estado === "PAGADA").length;
  const { count: nOfertas } = await supabaseCatalogo().from("catalogo_web").select("*", { count: "exact", head: true }).not("precio_oferta", "is", null);
  return (
    <div className="mx-auto max-w-3xl px-4 pb-16">
      <header className="flex items-center justify-between py-5">
        <Link href="/" className="text-lg font-bold">De Todo Un <span className="text-accent">Poquito</span></Link><ThemeToggle />
      </header>
      <div className="mb-4 flex items-center justify-between gap-3">
        <h1 className="text-xl font-bold">Mis pedidos</h1>
        <Link href="/mascotas" className="rounded-lg border border-line px-3 py-2 text-sm hover:bg-hover">Mis mascotas</Link>
      </div>
      {pago === "ok" && <p className="mb-3 rounded-lg border border-line bg-panel p-3 text-sm">¡Gracias! Estamos confirmando tu pago, en unos segundos se actualiza el estado del pedido.</p>}
      {pago === "pendiente" && <p className="mb-3 rounded-lg border border-line bg-panel p-3 text-sm">Tu pago quedó pendiente. Cuando se acredite, el pedido se marca como pagado.</p>}
      {pago === "error" && <p className="mb-3 rounded-lg border border-line bg-panel p-3 text-sm text-accent">El pago no se completó. Podés intentar de nuevo desde el pedido.</p>}
      {(nPend > 0 || nPag > 0 || (nOfertas ?? 0) > 0) && (
        <div className="mb-4 rounded-xl border border-line bg-panel p-4 text-sm space-y-1">
          <p className="font-semibold">Tu resumen</p>
          {nPend > 0 && <p>Tenés {nPend} {nPend === 1 ? "pedido pendiente de pago" : "pedidos pendientes de pago"}. Si no se paga en 24 h se anula solo.</p>}
          {nPag > 0 && <p>{nPag} {nPag === 1 ? "pedido pagado, en preparación o entrega" : "pedidos pagados, en preparación o entrega"}.</p>}
          {(nOfertas ?? 0) > 0 && <p>Hay {nOfertas} {nOfertas === 1 ? "producto en oferta" : "productos en oferta"} ahora. <Link href="/" className="underline hover:text-accent">Verlos</Link></p>}
        </div>
      )}
      {lista.length > 0 && <div className="mb-4"><CompartirReferido /></div>}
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
            {p.estado === "PENDIENTE" && ((p as { medios_pago?: { nombre?: string | null } | null }).medios_pago?.nombre ?? "").toLowerCase().includes("mercado") && <BotonPagar id={p.id_venta} />}
            {p.estado !== "PENDIENTE" && <BotonRepetir items={paraRepetir(p.id_venta)} />}
          </article>
        ))}
      </div>
      <PieTienda />
    </div>
  );
}
