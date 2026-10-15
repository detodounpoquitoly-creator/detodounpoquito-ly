import Link from "next/link";
import { usuarioActual } from "@/lib/supabase/server";
import ThemeToggle from "@/components/theme-toggle";
import { waContacto } from "@/lib/whatsapp";
import { supabaseAdmin } from "@/lib/supabase/admin";
import AvisosOfertas from "@/components/avisos-ofertas";
import Tienda, { type Prod, type Medio } from "@/components/tienda";
export default async function Home() {
  const { sb, user, rol } = await usuarioActual();
  const [p, m, c] = await Promise.all([
    sb.from("catalogo_web").select("*").order("categoria").order("nombre"),
    user ? sb.from("medios_pago").select("id_medio,nombre").eq("activo", true).order("id_medio") : Promise.resolve({ data: [] as Medio[] }),
    sb.from("configuracion").select("clave,valor"),
  ]);
  const conf = Object.fromEntries((c.data ?? []).map((r) => [r.clave, r.valor ?? ""]));

  // Ofertas en banner: hasta 2, vigentes. Lectura del servidor (datos públicos de la tienda).
  const ahora = new Date().toISOString();
  const ob = await supabaseAdmin().from("ofertas").select("id_producto,precio_oferta")
    .eq("activa", true).eq("banner", true).lte("desde", ahora)
    .or(`hasta.is.null,hasta.gt.${ahora}`).order("id_oferta", { ascending: false }).limit(2);
  const prodPorId = new Map(((p.data ?? []) as Prod[]).map((x) => [x.id_producto, x]));
  const banners = (ob.data ?? []).map((o) => ({
    id_producto: o.id_producto as number,
    precio_oferta: Number(o.precio_oferta),
    nombre: prodPorId.get(o.id_producto as number)?.nombre ?? "Producto",
    precio_publico: prodPorId.get(o.id_producto as number)?.precio_publico ?? null,
  }));
  const money = (n: number) => n.toLocaleString("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 });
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
          <AvisosOfertas />
          <ThemeToggle />
          {staff && <Link href="/panel" className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-fg">Panel</Link>}
          {user && !staff && <Link href="/pedidos" className="rounded-lg border border-line px-4 py-2 text-sm hover:bg-hover">Mis pedidos</Link>}
          {user ? <form action="/auth/salir" method="post"><button className="rounded-lg border border-line px-4 py-2 text-sm hover:bg-hover">Salir</button></form>
            : <Link href="/login" className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-fg">Ingresar</Link>}
        </div>
      </header>
      {banners.length > 0 && (
        <section className="mb-6 grid gap-3 sm:grid-cols-2" aria-label="Ofertas destacadas">
          {banners.map((b) => (
            <div key={b.id_producto} className="rounded-2xl bg-accent p-5 text-accent-fg">
              <p className="text-xs font-semibold uppercase tracking-wide opacity-80">Oferta</p>
              <p className="mt-1 text-lg font-bold">{b.nombre}</p>
              <p className="mt-1">
                {b.precio_publico != null && <s className="mr-2 opacity-70">{money(Number(b.precio_publico))}</s>}
                <span className="text-2xl font-extrabold">{money(b.precio_oferta)}</span>
              </p>
            </div>
          ))}
        </section>
      )}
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
