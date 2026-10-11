import Link from "next/link";
import { usuarioActual } from "@/lib/supabase/server";
import ThemeToggle from "@/components/theme-toggle";
import { waContacto } from "@/lib/whatsapp";
import Tienda, { type Prod, type Medio } from "@/components/tienda";
export default async function Home() {
  const { sb, user, rol } = await usuarioActual();
  const [p, m, c] = await Promise.all([
    sb.from("catalogo_web").select("*").order("categoria").order("nombre"),
    user ? sb.from("medios_pago").select("id_medio,nombre").eq("activo", true).order("id_medio") : Promise.resolve({ data: [] as Medio[] }),
    sb.from("configuracion").select("clave,valor"),
  ]);
  const conf = Object.fromEntries((c.data ?? []).map((r) => [r.clave, r.valor ?? ""]));
  const staff = rol === "vendedor" || rol === "administrador";
  return (
    <div className="mx-auto max-w-6xl px-4 pb-16">
      <header className="flex items-center justify-between py-5">
        <div className="flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.png" alt="De Todo Un Poquito" className="h-12 w-auto dark:invert" />
          <h1 className="text-lg font-bold tracking-tight">De Todo Un <span className="text-accent">Poquito</span></h1>
        </div>
        <div className="flex items-center gap-2">
          <ThemeToggle />
          {staff && <Link href="/panel" className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-fg">Panel</Link>}
          {user && !staff && <Link href="/pedidos" className="rounded-lg border border-line px-4 py-2 text-sm hover:bg-hover">Mis pedidos</Link>}
          {user ? <form action="/auth/salir" method="post"><button className="rounded-lg border border-line px-4 py-2 text-sm hover:bg-hover">Salir</button></form>
            : <Link href="/login" className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-fg">Ingresar</Link>}
        </div>
      </header>
      {conf.imagen_portada && conf.imagen_portada_modo !== "fondo" && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={conf.imagen_portada} alt="De Todo Un Poquito" className="mb-6 max-h-80 w-full rounded-2xl object-cover" />
      )}
      {conf.imagen_portada && conf.imagen_portada_modo === "fondo" && (
        <div aria-hidden className="pointer-events-none fixed inset-0 -z-10">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={conf.imagen_portada} alt="" className="size-full object-cover" />
          <div className="absolute inset-0 bg-white/85 dark:bg-neutral-950/85" />
        </div>
      )}
      <Tienda productos={(p.data ?? []) as Prod[]} medios={(m.data ?? []) as Medio[]} logueado={!!user} />
      <a href={waContacto()} target="_blank" rel="noopener noreferrer" aria-label="Escribinos por WhatsApp"
        className="fixed bottom-5 right-5 z-40 rounded-full bg-[#25D366] px-5 py-3 text-sm font-semibold text-white shadow-lg hover:brightness-95">
        WhatsApp
      </a>
      <footer className="mt-12 flex flex-wrap justify-center gap-4 border-t border-line pt-6 text-sm text-muted">
        <span>De Todo Un Poquito · Villa Gobernador Gálvez</span>
        {conf.instagram && <a href={conf.instagram} target="_blank" rel="noopener noreferrer" className="hover:text-accent">Instagram</a>}
        {conf.facebook && <a href={conf.facebook} target="_blank" rel="noopener noreferrer" className="hover:text-accent">Facebook</a>}
      </footer>
    </div>
  );
}
