import Link from "next/link";
import { BadgePercent, LayoutGrid, Tag } from "lucide-react";
import { supabaseServer, usuarioActual } from "@/lib/supabase/server";
import { puede } from "@/lib/permisos";
import NuevaVenta, { type Prod } from "./nueva-venta";
import PedidosLista from "./pedidos-lista";

export const metadata = {
  title: "Ventas",
  description: "Venta de mostrador, pedidos web y registro de pedidos archivados",
};

// Mismo patrón que Drive: una sola sección con pestañas. Cada pestaña depende de su permiso.
const TABS = [
  { id: "nueva", label: "Nueva venta", permiso: "ventas" },
  { id: "pedidos", label: "Pedidos web", permiso: "pedidos" },
  { id: "registro", label: "Registro", permiso: "pedidos" },
] as const;

export default async function Ventas({ searchParams }: { searchParams: Promise<{ tab?: string; agregar?: string }> }) {
  const sp = await searchParams;
  const { rol, permisos } = await usuarioActual();
  const visibles = TABS.filter((t) => puede(rol, permisos, t.permiso));
  const tab = visibles.find((t) => t.id === sp.tab) ?? visibles[0];
  const tabHref = (id: string) => `/panel/ventas?tab=${id}`;

  let contenido: React.ReactNode;
  if (tab.id === "nueva") {
    const sb = await supabaseServer();
    const [p, m, c, im] = await Promise.all([
      sb.from("panel_productos").select("id_producto,codigo_interno,nombre,marca,es_fraccion,tipo_fraccion,stock_actual,precio_publico,precio_oferta").eq("estado", "ACTIVO").order("nombre"),
      sb.from("medios_pago").select("id_medio,nombre").eq("activo", true).order("id_medio"),
      sb.from("clientes").select("id_cliente,nombre").eq("estado", "ACTIVO").order("nombre"),
      // La imagen viene de productos (panel_productos no la expone) y se junta acá para el buscador con imagen.
      sb.from("productos").select("id_producto,imagen_url").eq("estado", "ACTIVO"),
    ]);
    const imgMap = new Map((im.data ?? []).map((x) => [x.id_producto, x.imagen_url as string | null]));
    const productos = (p.data ?? []).map((x) => ({ ...x, imagen_url: imgMap.get((x as { id_producto: number }).id_producto) ?? null }));
    contenido = <NuevaVenta productos={productos as Prod[]} medios={m.data ?? []} clientes={c.data ?? []} agregarId={Number(sp.agregar) || undefined} />;
  } else {
    contenido = <PedidosLista registro={tab.id === "registro"} />;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">Ventas</h1>
        {/* Ly: creación de etiquetas, catálogo y ofertas desde Ventas, con botones prolijos. */}
        <div className="flex flex-wrap gap-2">
          <Link href="/panel/etiquetas" className="flex items-center gap-2 rounded-lg border border-line bg-panel px-3 py-2 text-sm font-semibold hover:bg-hover"><Tag size={16} /> Etiquetas</Link>
          <Link href="/panel/catalogo" className="flex items-center gap-2 rounded-lg border border-line bg-panel px-3 py-2 text-sm font-semibold hover:bg-hover"><LayoutGrid size={16} /> Catálogo</Link>
          <Link href="/panel/ofertas" className="flex items-center gap-2 rounded-lg border border-line bg-panel px-3 py-2 text-sm font-semibold hover:bg-hover"><BadgePercent size={16} /> Ofertas</Link>
        </div>
      </div>

      {visibles.length > 1 && (
        <nav className="flex flex-wrap gap-2" aria-label="Secciones de ventas">
          {visibles.map((t) => (
            <Link key={t.id} href={tabHref(t.id)}
              className={`rounded-md px-3 py-1.5 text-sm ${tab.id === t.id ? "bg-accent font-semibold text-accent-fg" : "border border-line bg-panel hover:bg-hover"}`}>
              {t.label}
            </Link>
          ))}
        </nav>
      )}

      {contenido}
    </div>
  );
}
