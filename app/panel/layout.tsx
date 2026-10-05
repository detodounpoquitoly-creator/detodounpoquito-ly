import Link from "next/link";
import { redirect } from "next/navigation";
import { PackageCheck, Package, Boxes, ShoppingCart, Receipt, Truck, ClipboardList, Tag, Building2, Store, LogOut } from "lucide-react";
import { usuarioActual } from "@/lib/supabase/server";
import ThemeToggle from "@/components/theme-toggle";
export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const { user, rol, nombre } = await usuarioActual();
  if (!user) redirect("/login");
  if (rol === "cliente") redirect("/");
  const admin = rol === "administrador";
  const items = [
    { href: "/panel/stock", label: "Stock", icon: Boxes, ok: true },
    { href: "/panel/ventas", label: "Ventas", icon: ShoppingCart, ok: true },
    { href: "/panel/pedidos", label: "Pedidos web", icon: PackageCheck, ok: true },
    ...(admin ? [
      { href: "/panel/productos", label: "Productos", icon: Package, ok: true },
      { href: "/panel/ofertas", label: "Ofertas", icon: Tag, ok: true },
      { href: "/panel/ingreso", label: "Ingreso de mercadería", icon: Truck, ok: true },
      { href: "/panel/compras", label: "Compras", icon: Receipt, ok: true },
      { href: "/panel/proveedores", label: "Proveedores", icon: Building2, ok: true },
      { href: "/panel/propuestas", label: "Propuestas de compra", icon: ClipboardList, ok: true },
    ] : []),
  ];
  return (
    <div className="flex min-h-screen">
      <aside className="flex w-60 shrink-0 flex-col border-r border-line bg-panel p-3">
        <div className="px-3 py-3"><p className="font-bold">De Todo Un <span className="text-accent">Poquito</span></p><p className="text-xs text-muted">{nombre} · {rol}</p></div>
        <nav className="mt-2 flex-1 space-y-1">
          {items.map(({ href, label, icon: Icon, ok }) => ok
            ? <Link key={label} href={href} className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-semibold hover:bg-hover"><Icon size={18} />{label}</Link>
            : <span key={label} className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-muted opacity-60"><Icon size={18} />{label}<em className="ml-auto text-[10px] not-italic">pronto</em></span>)}
        </nav>
        <div className="flex items-center gap-2 border-t border-line pt-3">
          <Link href="/" className="flex flex-1 items-center gap-2 rounded-lg px-3 py-2 text-sm text-muted hover:bg-hover"><Store size={16} />Tienda</Link>
          <ThemeToggle />
          <form action="/auth/salir" method="post"><button aria-label="Salir" className="grid size-9 place-items-center rounded-lg border border-line hover:bg-hover"><LogOut size={16} /></button></form>
        </div>
      </aside>
      <main className="flex-1 p-6">{children}</main>
    </div>
  );
}
