import Link from "next/link";
import { redirect } from "next/navigation";
import { HardDrive, PackageCheck, Package, Boxes, ShoppingCart, Receipt, Truck, ClipboardList, Tag, Building2, Store, LogOut, UserCog, Sparkles, Palette, AlertCircle, Gift, Image, FlaskConical, Camera, FileText, type LucideIcon } from "lucide-react";
import { usuarioActual } from "@/lib/supabase/server";
import { SECCIONES } from "@/lib/secciones";
import { puede } from "@/lib/permisos";
import { waInvitar } from "@/lib/whatsapp";
import ThemeToggle from "@/components/theme-toggle";
import LowStockAlert from "@/components/panel/LowStockAlert";

const ICONOS: Record<string, LucideIcon> = {
  stock: Boxes, ventas: ShoppingCart, pedidos: PackageCheck, productos: Package, ofertas: Tag,
  ingreso: Truck, compras: Receipt, proveedores: Building2, propuestas: ClipboardList, drive: HardDrive,
};

export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const { user, rol, nombre, permisos } = await usuarioActual();
  if (!user) redirect("/login");
  if (rol === "cliente") redirect("/");
  const items = [
    // "Productos y stock" se muestra con el permiso productos o stock; las secciones con menu: false no tienen entrada propia.
    ...SECCIONES.filter((s) => !("menu" in s) && (puede(rol, permisos, s.k) || (s.k === "productos" && puede(rol, permisos, "stock"))))
      .map((s) => ({ href: s.href, label: s.label, icon: ICONOS[s.k] })),
    { href: "/panel/asistente", label: "Asistente", icon: Sparkles },
    ...(rol === "administrador" ? [{ href: "/panel/ingreso/costos", label: "Costos de comprobantes", icon: Receipt }] : []),
    ...(rol === "administrador" ? [{ href: "/panel/cargadedocumentos", label: "Cargar documentos", icon: Camera }] : []),
    ...(rol === "administrador" ? [{ href: "/panel/ingreso/comprobantes", label: "Comprobantes", icon: FileText }] : []),
    ...(rol === "administrador" ? [{ href: "/panel/laboratorio", label: "Laboratorio", icon: FlaskConical }] : []),
    ...(rol === "administrador" || permisos.includes("productos.imagen") ? [{ href: "/panel/imagenes", label: "Confirmar imágenes", icon: Image }] : []),
    ...((rol === "administrador" || permisos.includes("productos.stock")) ? [{ href: "/panel/stock-rapido", label: "Stock rápido", icon: PackageCheck }] : []),
    ...(rol === "administrador" ? [{ href: "/panel/crecimiento", label: "Recomendaciones", icon: Gift }] : []),
    ...(rol === "administrador" ? [{ href: "/panel/usuarios", label: "Usuarios y permisos", icon: UserCog }] : []),
    ...(rol === "administrador" ? [{ href: "/panel/apariencia", label: "Apariencia", icon: Palette }] : []),
  ];
  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <aside className="flex w-full shrink-0 flex-col border-b border-line bg-panel p-3 md:w-60 md:border-b-0 md:border-r">
        <div className="px-3 py-3"><p className="font-bold">De Todo Un <span className="text-accent">Poquito</span></p><p className="text-xs text-muted">{nombre} · {rol}</p></div>
        <nav className="mt-2 grid grid-cols-2 gap-1 md:flex-1 md:block md:space-y-1">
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
        {rol === "administrador" && <LowStockAlert />}
        {children}
      </main>
    </div>
  );
}
