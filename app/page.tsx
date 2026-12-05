import { supabaseCatalogo } from "@/lib/supabase/publico";
import Link from "next/link";
import { redirect } from "next/navigation";
import { usuarioActual } from "@/lib/supabase/server";
import ThemeToggle from "@/components/theme-toggle";
import { waContacto } from "@/lib/whatsapp";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { traerTodo } from "@/lib/supabase/todo";
import AvisosOfertas from "@/components/avisos-ofertas";
import CarritoCabecera from "@/components/carrito-cabecera";
import Tienda, { type Prod, type Medio } from "@/components/tienda";
import PieTienda from "@/components/legal/pie-tienda";
import BannerOferta from "@/components/banner-oferta";
import { MAX_BANNERS } from "@/lib/ofertas";
import { configCarga } from "@/lib/apariencia-carga";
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

// Fisher-Yates: en cada carga del servidor el carrusel muestra 4 ofertas al azar.
function mezclar<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

export default async function Home({ searchParams }: { searchParams: Promise<{ tienda?: string }> }) {
  const { sb, user, rol } = await usuarioActual();
  const staff = rol === "vendedor" || rol === "administrador";
  // Copia interna (Cloudflare): el equipo entra directo al tablero y los clientes siguen viendo la tienda.
  // ?tienda=1 es la salida para que el equipo pueda mirar la tienda desde el tablero.
  if (process.env.MODO_INTERNO === "1" && staff && (await searchParams).tienda !== "1") redirect("/tablero");
  const [p, m, c] = await Promise.all([
    traerTodo((a, b) => supabaseCatalogo().from("catalogo_web").select("*").order("categoria").order("nombre").order("id_producto").range(a, b)),
    // Los medios de pago se muestran también a invitados: se leen con el cliente admin (dato público id+nombre).
    supabaseAdmin().from("medios_pago").select("id_medio,nombre").eq("activo", true).order("id_medio"),
    sb.from("configuracion").select("clave,valor"),
  ]);
  const conf = Object.fromEntries((c.data ?? []).map((r) => [r.clave, r.valor ?? ""]));

  // Ofertas en banner: hasta MAX_BANNERS, vigentes. Lectura del servidor (datos públicos de la tienda).
  const ahora = new Date().toISOString();
  const ob = await supabaseAdmin().from("ofertas").select("id_producto,precio_oferta")
    .eq("activa", true).eq("banner", true).lte("desde", ahora)
    .or(`hasta.is.null,hasta.gt.${ahora}`).order("id_oferta", { ascending: false }).limit(MAX_BANNERS);
  const prodPorId = new Map(((p.data ?? []) as Prod[]).map((x) => [x.id_producto, x]));
  const banners = (ob.data ?? []).map((o) => ({
    id_producto: o.id_producto as number,
    precio_oferta: Number(o.precio_oferta),
    nombre: prodPorId.get(o.id_producto as number)?.nombre ?? "Producto",
    precio_publico: prodPorId.get(o.id_producto as number)?.precio_publico ?? null,
    imagen_url: prodPorId.get(o.id_producto as number)?.imagen_url ?? null,
  }));
  const bannersAzar = mezclar(banners).slice(0, 4);
  return (
    <div className="mx-auto max-w-6xl px-4 pb-16">
      {/* flex-wrap: en el celular los botones bajan de renglón en vez de ensanchar la página */}
      <header className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 py-4 sm:py-5">
        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo-sin-fondo.png" alt="De Todo Un Poquito" className="h-10 w-auto shrink-0 dark:invert sm:h-12" />
          {/* Siempre visible. Sin cuenta, lleva a crear la cuenta de cliente para cargar la mascota. */}
          {!staff && <Link href={user ? "/mascotas" : "/login?modo=registro&next=/mascotas"} className="shrink-0 rounded-lg border border-line px-3 py-2 text-sm hover:bg-hover">Mis mascotas</Link>}
          <h1 className="text-base font-bold leading-tight tracking-tight sm:text-lg">De Todo Un <span className="text-accent">Poquito</span></h1>
        </div>
        <div className="ml-auto flex shrink-0 items-center gap-2">
          <AvisosOfertas />
          <ThemeToggle />
          {staff && <Link href="/panel" className="rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-accent-fg sm:px-4">Panel</Link>}
          {user && !staff && <Link href="/pedidos" className="rounded-lg border border-line px-3 py-2 text-sm hover:bg-hover sm:px-4">Mis pedidos</Link>}
          <CarritoCabecera />
          {user ? <form action="/auth/salir" method="post"><button className="rounded-lg border border-line px-3 py-2 text-sm hover:bg-hover sm:px-4">Salir</button></form>
            : <Link href="/login" className="rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-accent-fg sm:px-4">Ingresar</Link>}
        </div>
      </header>
      {bannersAzar.length > 0 && (
        <section className="mb-8" aria-label="Ofertas destacadas">
          <div className="mb-3 flex items-center gap-2">
            <span className="relative flex size-2.5" aria-hidden>
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-accent opacity-60 motion-reduce:animate-none" />
              <span className="relative inline-flex size-2.5 rounded-full bg-accent" />
            </span>
            <h2 className="text-xs font-bold uppercase tracking-[0.2em] text-accent">Ofertas para tu peludo 🐾</h2>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            {bannersAzar.map((b) => <BannerOferta key={b.id_producto} b={b} />)}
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
      <Tienda productos={(p.data ?? []) as Prod[]} medios={(m.data ?? []) as Medio[]} logueado={!!user} carga={configCarga(conf)} />
      <a href={waContacto()} target="_blank" rel="noopener noreferrer" aria-label="Escribinos por WhatsApp"
        className="fixed bottom-5 left-5 z-40 [body[data-asistente]_&]:hidden rounded-full bg-[#25D366] sm:left-auto sm:right-5 px-5 py-3 text-sm font-semibold text-white shadow-lg hover:brightness-95">
        WhatsApp
      </a>
      <PieTienda />
    </div>
  );
}
