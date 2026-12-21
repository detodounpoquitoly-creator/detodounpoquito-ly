import Link from "next/link";
import { redirect } from "next/navigation";
import { HardDrive, PackageCheck, Package, Boxes, ShoppingCart, Receipt, Truck, ClipboardList, Tag, Building2, Store, LogOut, UserCog, Sparkles, Palette, FlaskConical, HelpCircle, Camera, FileText, Gift, LayoutGrid, type LucideIcon } from "lucide-react";
import { usuarioActual } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { SECCIONES } from "@/lib/secciones";
import { puede } from "@/lib/permisos";
import { waInvitar } from "@/lib/whatsapp";
import ThemeToggle from "@/components/theme-toggle";

const ICONOS: Record<string, LucideIcon> = {
  stock: Boxes, ventas: ShoppingCart, pedidos: PackageCheck, productos: Package, ofertas: Tag,
  ingreso: Truck, compras: Receipt, proveedores: Building2, propuestas: ClipboardList, drive: HardDrive,
};

export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const { user, rol, nombre, permisos } = await usuarioActual();
  if (!user) redirect("/login");
  if (rol === "cliente") redirect("/");
  const admin = rol === "administrador";
  const todos = [
    { key: "asistente", href: "/panel/asistente", label: "Asistente", icon: Sparkles, show: true },
    { key: "producto", href: "/panel/productos", label: "Producto venta", icon: Package, show: puede(rol, permisos, "productos") || puede(rol, permisos, "stock") },
    { key: "ventas", href: "/panel/ventas", label: "Ventas", icon: ShoppingCart, show: puede(rol, permisos, "ventas") },
    { key: "drive", href: "/panel/drive", label: "Drive", icon: HardDrive, show: puede(rol, permisos, "drive") },
    { key: "propuestas", href: "/panel/propuestas", label: "Propuestas de compra $", icon: ClipboardList, show: puede(rol, permisos, "propuestas") },
    { key: "costos", href: "/panel/ingreso/costos", label: "Costos de comprobantes", icon: Receipt, show: admin },
    { key: "cargar_documentos", href: "/cargadedocumentos", label: "Cargar documentos", icon: Camera, show: admin },
    { key: "comprobantes", href: "/panel/ingreso/comprobantes", label: "Comprobantes", icon: FileText, show: admin },
    { key: "stock_rapido", href: "/panel/stock-rapido", label: "Stock rápido", icon: PackageCheck, show: admin || permisos.includes("productos.stock") },
    // Relevamiento local: link directo /relevamiento (compartible con el local, solo lectura). Acá solo lo ve Ly.
    { key: "relevamiento_local", href: "/relevamiento", label: "Relevamiento local", icon: ClipboardList, show: admin },
    { key: "laboratorio", href: "/panel/laboratorio", label: "Laboratorio", icon: FlaskConical, show: admin },
    { key: "recomendaciones", href: "/panel/crecimiento", label: "Recomendaciones", icon: Gift, show: admin },
    { key: "usuarios", href: "/panel/usuarios", label: "Usuarios y permisos", icon: UserCog, show: admin },
    { key: "apariencia", href: "/panel/apariencia", label: "Apariencia", icon: Palette, show: admin },
    { key: "vista_producto", href: "/panel/vistas/producto", label: "Producto (vista nueva)", icon: Package, show: admin },
    { key: "vista_ingresos", href: "/panel/vistas/ingresos", label: "Ingresos (vista nueva)", icon: Truck, show: admin },
    { key: "vista_lista", href: "/panel/vistas/lista", label: "Lista (vista nueva)", icon: ClipboardList, show: admin },
    { key: "ayuda", href: "/panel/ayuda", label: "Ayuda", icon: HelpCircle, show: true },
    { key: "vista_proveedor", href: "/panel/vistas/proveedor", label: "Proveedor (vista nueva)", icon: Building2, show: admin },
    { key: "vista_comprobantes", href: "/panel/vistas/comprobantes", label: "Comprobantes (vista nueva)", icon: FileText, show: admin },
  ];
  // Ly: el menú se arma en el Laboratorio (mismo mecanismo que las grillas).
  const { data: cfgMenu } = await supabaseAdmin().from("configuracion").select("valor").eq("clave", "vistas_columnas_panel").maybeSingle();
  let activeKeys: string[] | null = null;
  try {
    const j = JSON.parse(cfgMenu?.valor ?? "null");
    if (Array.isArray(j) && j.length) activeKeys = j.map((x: unknown) => typeof x === "string" ? x : (x as { key?: string })?.key).filter((k): k is string => typeof k === "string" && k.length > 0);
  } catch { activeKeys = null; }
  // La Ayuda siempre está en el menú (los clientes no llegan acá: el layout los manda a la tienda), aunque el menú esté personalizado en el Laboratorio.
  const conAyuda = activeKeys && !activeKeys.includes("ayuda") ? [...activeKeys, "ayuda"] : activeKeys;
  const items = conAyuda
    ? conAyuda.map((k) => todos.find((x) => x.key === k)).filter((x): x is (typeof todos)[number] => !!x && x.show)
    : todos.filter((x) => x.show);
  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <aside className="flex w-full shrink-0 flex-col overflow-y-auto border-b border-line bg-panel p-3 md:h-screen md:w-60 md:border-b-0 md:border-r">
        <div className="px-3 py-3"><p className="font-bold">De Todo Un <span className="text-accent">Poquito</span></p><p className="text-xs text-muted">{nombre} · {rol}</p></div>
        <nav className="mt-2 grid grid-cols-2 gap-1 md:flex-1 md:block md:space-y-1">
          {/* El tablero no pasa por el menú configurable: siempre está para volver desde el panel. */}
          <Link href="/tablero" className="flex items-center gap-2 rounded-lg px-3 py-2.5 text-sm font-semibold hover:bg-hover md:gap-3"><LayoutGrid size={18} />Tablero</Link>
          {items.map(({ href, label, icon: Icon }) => (
            <Link key={href} href={href} className="flex items-center gap-2 rounded-lg px-3 py-2.5 text-sm font-semibold hover:bg-hover md:gap-3"><Icon size={18} />{label}</Link>
          ))}
        </nav>
        <a href={waInvitar()} target="_blank" rel="noopener noreferrer" className="mb-2 mt-2 rounded-lg border border-line px-3 py-2.5 text-sm font-semibold hover:bg-hover">Invitar por WhatsApp</a>
        <div className="flex items-center gap-2 border-t border-line pt-3">
          <Link href="/" className="flex flex-1 items-center gap-2 rounded-lg px-3 py-2 text-sm text-muted hover:bg-hover"><Store size={16} />Tienda</Link>
          <ThemeToggle />
          <form action="/auth/salir" method="post"><button aria-label="Salir" className="grid size-9 place-items-center rounded-lg border border-line hover:bg-hover"><LogOut size={16} /></button></form>
        </div>
      </aside>
      <main className="min-w-0 flex-1 p-4 md:p-6">
        {children}
      </main>
    </div>
  );
}
