import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { usuarioActual } from "@/lib/supabase/server";
import Imprimir from "./imprimir";
import { NEGOCIO, direccionCompleta } from "@/lib/negocio";
import CompartirReferido from "@/components/crecimiento/CompartirReferido";

const money = (n: number) => Number(n).toLocaleString("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 2 });
const cant = (n: number) => Number(n).toLocaleString("es-AR", { maximumFractionDigits: 3 });
// La base guarda la hora en UTC sin zona: se la marca como UTC y se muestra en hora de Argentina.
const fecha = (s: string) =>
  new Date(/(Z|[+-]\d\d:?\d\d)$/.test(s) ? s : s + "Z").toLocaleString("es-AR", { timeZone: "America/Argentina/Buenos_Aires", dateStyle: "short", timeStyle: "short" });

const ESTADOS: Record<string, string> = { PENDIENTE: "Pendiente de pago", PAGADA: "Pagado", ENTREGADA: "Entregado", ANULADA: "Anulado", CONFIRMADA: "Pagado" };

type Item = { nombre: string; es_fraccion: boolean; tipo_fraccion: string | null; cantidad: number; precio_unitario: number; importe_total: number };
type Venta = {
  id_venta: number; fecha_venta: string; estado: string; canal: string;
  subtotal: number; descuento_global: number; total: number; costo_envio: number; nota_pedido: string | null;
  clientes: { nombre: string; telefono: string | null } | null;
  medios_pago: { nombre: string } | null;
};
type Pago = { monto: number; medios_pago: { nombre: string } | null };

const Sep = () => <hr className="my-2 border-t border-dashed border-black" />;
const Fila = ({ a, b, fuerte }: { a: string; b: string; fuerte?: boolean }) => (
  <div className={`flex justify-between gap-2 ${fuerte ? "font-bold" : ""}`}><span>{a}</span><span className="text-right">{b}</span></div>
);

export default async function Ticket({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tipo?: string }> }) {
  const { id } = await params;
  const { tipo } = await searchParams;
  const n = Number(id);
  if (!Number.isInteger(n) || n <= 0) notFound();

  const { sb, user, rol } = await usuarioActual();
  if (!user) redirect("/login");

  // Las políticas de la base deciden qué se ve: el cliente solo sus pedidos, el personal todo.
  const [v, it, pg] = await Promise.all([
    sb.from("ventas").select("id_venta,fecha_venta,estado,canal,subtotal,descuento_global,total,nota_pedido,costo_envio,clientes(nombre,telefono),medios_pago!id_medio_pedido(nombre)").eq("id_venta", n).maybeSingle(),
    sb.from("items_venta").select("id_producto,cantidad,precio_unitario,importe_total").eq("id_venta", n),
    sb.from("pagos").select("monto,medios_pago(nombre)").eq("id_venta", n),
  ]);
  if (v.error) return <p className="p-6 text-accent">No se pudo cargar el ticket: {v.error.message}</p>;
  if (!v.data) notFound();

  const venta = v.data as unknown as Venta;

  // Enrich items with product names and details from the productos table
  const rawItems = (it.data ?? []) as (Record<string, unknown> & { id_producto: number })[];
  const enrichedItems: Item[] = await Promise.all(rawItems.map(async (ri) => {
    const { data: p } = await sb.from("productos").select("nombre,es_fraccion,tipo_fraccion").eq("id_producto", ri.id_producto).single();
    return {
      nombre: p?.nombre ?? "Producto desconocido",
      es_fraccion: p?.es_fraccion ?? false,
      tipo_fraccion: p?.tipo_fraccion ?? null,
      cantidad: Number(ri.cantidad),
      precio_unitario: Number(ri.precio_unitario),
      importe_total: Number(ri.importe_total),
    };
  }));

  const items = enrichedItems;
  const pagos = (pg.data ?? []) as unknown as Pago[];
  const envio = tipo === "envio";
  const titulo = envio ? "COMPROBANTE DE ENVÍO"
    : venta.estado === "PENDIENTE" ? "VENTA PENDIENTE"
    : venta.estado === "ANULADA" ? "VENTA ANULADA"
    : "COMPROBANTE DE VENTA";
  // descuento_global es un monto (el descuento por recomendación de crear_pedido), no un porcentaje.
  const descuento = Number(venta.descuento_global ?? 0);
  const pendiente = venta.estado === "PENDIENTE";
  const costoEnvio = Number(venta.costo_envio ?? 0);
  const aPagar = Number(venta.subtotal) - descuento + costoEnvio;

  return (
    <div className="min-h-screen bg-hover p-4 print:bg-white print:p-0">
      <style>{"@page{size:80mm 160mm;margin:0}"}</style>
      <div className="mx-auto mb-4 flex max-w-md flex-wrap items-center gap-2 print:hidden">
        <Imprimir />
        <Link href={`/ticket/${venta.id_venta}`} className="rounded-lg border border-line px-3 py-2 text-sm hover:bg-panel">Ticket de venta</Link>
        <Link href={`/ticket/${venta.id_venta}?tipo=envio`} className="rounded-lg border border-line px-3 py-2 text-sm hover:bg-panel">Ticket de envío</Link>
      </div>

      <article className="mx-auto min-h-[160mm] w-[80mm] bg-white p-[4mm] text-[11px] leading-tight text-black shadow print:shadow-none">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo-sin-fondo.png" alt="De Todo Un Poquito" className="mx-auto h-16 w-auto" />
        <p className="mt-1 text-center text-sm font-bold">{titulo}</p>
        <p className="text-center">{venta.canal === "WEB" ? "Pedido web" : "Venta"} #{venta.id_venta}</p>
        <Sep />
        <Fila a="Fecha" b={fecha(venta.fecha_venta)} />
        <Fila a={envio ? "Destinatario" : "Cliente"} b={venta.clientes?.nombre ?? "Consumidor final"} />
        {venta.clientes?.telefono && <Fila a="Teléfono" b={venta.clientes.telefono} />}
        <Fila a="Estado" b={ESTADOS[venta.estado] ?? venta.estado} />
        <Sep />

        {items.length === 0 && <p className="text-center">Sin detalle de productos</p>}
        <ul className="space-y-1">
          {items.map((i, k) => (
            <li key={k}>
              <div className="flex justify-between gap-2">
                <span>{cant(i.cantidad)}{i.es_fraccion && i.tipo_fraccion ? ` ${i.tipo_fraccion}` : ""} × {i.nombre}</span>
                {!envio && <span className="shrink-0">{money(i.importe_total)}</span>}
              </div>
              {!envio && Number(i.cantidad) !== 1 && <p className="pl-2 text-[10px]">{money(i.precio_unitario)} c/u</p>}
            </li>
          ))}
        </ul>
        <Sep />

        {envio ? (
          <>
            {venta.nota_pedido && (<><p className="font-bold">Dirección / aclaraciones</p><p className="whitespace-pre-wrap">{venta.nota_pedido}</p><Sep /></>)}
            {costoEnvio > 0 && <Fila a="Costo de envío" b={money(costoEnvio)} />}
            {pendiente
              ? <div className="flex items-baseline justify-between"><span className="font-bold">A COBRAR</span><span className="text-base font-bold">{money(aPagar)}</span></div>
              : <p className="text-center font-bold">PAGADO — nada que cobrar</p>}
          </>
        ) : (
          <>
            {descuento > 0.009 && (<><Fila a="Subtotal" b={money(venta.subtotal)} /><Fila a="Descuento" b={`- ${money(descuento)}`} /></>)}
            {costoEnvio > 0 && <Fila a="Costo de envío" b={money(costoEnvio)} />}
            <div className="flex items-baseline justify-between"><span className="font-bold">TOTAL</span><span className="text-base font-bold">{money(aPagar)}</span></div>
            {venta.medios_pago?.nombre && <Fila a="Medio de pago" b={venta.medios_pago.nombre} />}
            {venta.canal !== "WEB" && pagos.map((p, k) => <Fila key={k} a={p.medios_pago?.nombre ?? "Pago"} b={money(p.monto)} />)}
            {venta.nota_pedido && <p className="mt-2 whitespace-pre-wrap">Nota: {venta.nota_pedido}</p>}
          </>
        )}

        <Sep />
        <p className="text-center text-[10px]">Comprobante no fiscal<br />No válido como factura</p>
        <p className="mt-1 text-center">¡Gracias por tu compra!</p>
        <Sep />
        <div className="text-center text-[10px]">
          <p className="font-bold">{NEGOCIO.nombreComercial}</p>
          <p>{direccionCompleta}</p>
          <p>{NEGOCIO.razonSocial}</p>
          <p>CUIT {NEGOCIO.cuit}</p>
          <p>Tel. {NEGOCIO.telefono} · WhatsApp {NEGOCIO.whatsappVisible}</p>
          <p>{NEGOCIO.horarioTexto}</p>
        </div>
      </article>
      {venta.canal === "WEB" && rol === "cliente" && <div className="mx-auto mt-4 max-w-md"><CompartirReferido origen="compartir_compra" /></div>}
    </div>
  );
}
