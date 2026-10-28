import Link from "next/link";
import { usuarioActual } from "@/lib/supabase/server";
import ThemeToggle from "@/components/theme-toggle";
import { waContacto } from "@/lib/whatsapp";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { traerTodo } from "@/lib/supabase/todo";
import AvisosOfertas from "@/components/avisos-ofertas";
import Tienda, { type Prod, type Medio } from "@/components/tienda";
import BotonCompartirOferta from "@/components/crecimiento/BotonCompartirOferta";
import type { Metadata } from "next";

// Link compartido de un producto (?p=id): la vista previa de WhatsApp muestra nombre, precio y foto.
export async function generateMetadata({ searchParams }: { searchParams: Promise<{ p?: string }> }): Promise<Metadata> {
  const id = Number((await searchParams).p);
  if (!Number.isInteger(id) || id <= 0) return {};
  const { data: p } = await supabaseAdmin().from("catalogo_web").select("nombre,precio_publico,precio_oferta,imagen_url").eq("id_producto", id).maybeSingle();
  if (!p) return {};
  const precio = Number(p.precio_oferta ?? p.precio_publico ?? 0);
  const titulo = `${p.precio_oferta != null ? "Oferta: " : ""}${p.nombre}${precio ? ` a ${precio.toLocaleString("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 })}` : ""}`;
  const descripcion = "De Todo Un Poquito · Pet shop en Villa Gobernador Gálvez. Pedí online y retirá o recibí en tu casa.";
  return {
    title: titulo, description: descripcion,
    openGraph: { title: titulo, description: descripcion, images: p.imagen_url ? [p.imagen_url] : ["/logo.png"] },
  };
}

export default async function Home() {
  const { sb, user, rol } = await usuarioActual();
  const [p, m, c] = await Promise.all([
    traerTodo((a, b) => sb.from("catalogo_web").select("*").order("categoria").order("nombre").order("id_producto").range(a, b)),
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
    imagen_url: prodPorId.get(o.id_producto as number)?.imagen_url ?? null,
  }));
  const money = (n: number) => n.toLocaleString("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 });
  const staff = rol === "vendedor" || rol === "administrador";
  return (
    <div className="mx-auto max-w-6xl px-4 pb-16">
      {/* flex-wrap: en el celular los botones bajan de renglón en vez de ensanchar la página */}
      <header className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 py-4 sm:py-5">
        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.png" alt="De Todo Un Poquito" className="h-10 w-auto shrink-0 dark:invert sm:h-12" />
          <h1 className="text-base font-bold leading-tight tracking-tight sm:text-lg">De Todo Un <span className="text-accent">Poquito</span></h1>
        </div>
        <div className="ml-auto flex shrink-0 items-center gap-2">
          <AvisosOfertas />
          <ThemeToggle />
          {staff && <Link href="/panel" className="rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-accent-fg sm:px-4">Panel</Link>}
          {user && !staff && <Link href="/mascotas" className="hidden rounded-lg border border-line px-3 py-2 text-sm hover:bg-hover sm:block sm:px-4">Mis mascotas</Link>}
          {user && !staff && <Link href="/pedidos" className="rounded-lg border border-line px-3 py-2 text-sm hover:bg-hover sm:px-4">Mis pedidos</Link>}
          {user ? <form action="/auth/salir" method="post"><button className="rounded-lg border border-line px-3 py-2 text-sm hover:bg-hover sm:px-4">Salir</button></form>
            : <Link href="/login" className="rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-accent-fg sm:px-4">Ingresar</Link>}
        </div>
      </header>
      {banners.length > 0 && (
        <section className="mb-8" aria-label="Ofertas destacadas">
          <div className="mb-3 flex items-center gap-2">
            <span className="relative flex size-2.5" aria-hidden>
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-accent opacity-60 motion-reduce:animate-none" />
              <span className="relative inline-flex size-2.5 rounded-full bg-accent" />
            </span>
            <h2 className="text-xs font-bold uppercase tracking-[0.2em] text-accent">Ofertas destacadas</h2>
          </div>
          <div className={`grid gap-4 ${banners.length > 1 ? "sm:grid-cols-2" : ""}`}>
            {banners.map((b) => {
              const antes = b.precio_publico != null ? Number(b.precio_publico) : null;
              const ahorro = antes && antes > b.precio_oferta ? antes - b.precio_oferta : 0;
              const pct = antes && ahorro ? Math.round((ahorro / antes) * 100) : 0;
              return (
                <article key={b.id_producto}
                  className="group relative isolate overflow-hidden rounded-3xl bg-linear-to-br from-accent via-accent to-rose-800 p-6 text-accent-fg shadow-lg shadow-accent/25 ring-1 ring-white/10 transition duration-300 hover:-translate-y-0.5 hover:shadow-xl hover:shadow-accent/30 motion-reduce:transition-none motion-reduce:hover:translate-y-0">
                  <div aria-hidden className="absolute -right-12 -top-12 -z-10 size-44 rounded-full bg-white/15 blur-2xl transition-transform duration-500 group-hover:scale-125 motion-reduce:transition-none" />
                  <div aria-hidden className="absolute -bottom-16 -left-10 -z-10 size-40 rounded-full bg-black/10 blur-2xl" />
                  <div className="flex items-start gap-4">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-white/20 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider backdrop-blur-sm">Oferta</span>
                        {pct > 0 && <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-extrabold text-accent shadow-sm">-{pct}%</span>}
                      </div>
                      <h3 className="mt-3 line-clamp-2 text-xl font-bold leading-tight sm:text-2xl">{b.nombre}</h3>
                      <div className="mt-4 flex flex-wrap items-end gap-x-3 gap-y-1">
                        <span className="text-4xl font-black tracking-tight tabular-nums">{money(b.precio_oferta)}</span>
                        {ahorro > 0 && <s className="pb-1 text-sm tabular-nums opacity-70">{money(antes!)}</s>}
                      </div>
                      {ahorro > 0 && <p className="mt-1 text-sm font-medium opacity-90">Ahorrás {money(ahorro)}</p>}
                      <BotonCompartirOferta id_producto={b.id_producto} nombre={b.nombre} precio={money(b.precio_oferta)}
                        className="mt-4 border-white/40 bg-white/15 text-accent-fg backdrop-blur-sm hover:bg-white/25" />
                    </div>
                    {b.imagen_url && (
                      <div className="size-24 shrink-0 rotate-3 overflow-hidden rounded-2xl bg-white p-2 shadow-md transition-transform duration-300 group-hover:rotate-0 motion-reduce:transition-none sm:size-28">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={b.imagen_url} alt="" loading="lazy" className="size-full object-contain" />
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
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
