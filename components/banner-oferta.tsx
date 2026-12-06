import BotonCompartirOferta from "@/components/crecimiento/BotonCompartirOferta";

export type BannerOferta = {
  id_producto: number;
  nombre: string;
  precio_oferta: number;
  precio_publico: number | null;
  imagen_url: string | null;
};

const money = (n: number) => n.toLocaleString("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 });

// Huellita de mascota: decora la tarjeta.
function Huella({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden fill="currentColor" className={className}>
      <ellipse cx="12" cy="16" rx="5" ry="4.2" /><circle cx="6" cy="10" r="2.2" /><circle cx="10" cy="6.5" r="2.2" /><circle cx="14" cy="6.5" r="2.2" /><circle cx="18" cy="10" r="2.2" />
    </svg>
  );
}

// Tarjeta de oferta: la foto del producto es el fondo; el precio va en una chapita y el sello gira al pasar el mouse.
export default function BannerOferta({ b }: { b: BannerOferta }) {
  const antes = b.precio_publico != null ? Number(b.precio_publico) : null;
  const ahorro = antes && antes > b.precio_oferta ? antes - b.precio_oferta : 0;
  const pct = antes && ahorro ? Math.round((ahorro / antes) * 100) : 0;
  return (
    <article className="group relative isolate flex aspect-[4/5] flex-col justify-end overflow-hidden rounded-[1.75rem] bg-accent text-accent-fg shadow-lg shadow-accent/25 ring-2 ring-white/80 transition duration-300 hover:-translate-y-1 hover:shadow-xl motion-reduce:transition-none motion-reduce:hover:translate-y-0 dark:ring-white/10">
      {b.imagen_url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={b.imagen_url} alt="" loading="lazy" className="absolute inset-0 -z-20 size-full bg-white object-cover transition duration-500 group-hover:scale-105 motion-reduce:transition-none" />
      ) : (
        <div aria-hidden className="absolute inset-0 -z-20 bg-linear-to-br from-accent to-neutral-800" />
      )}
      {/* Degradé para que el texto se lea sobre cualquier foto */}
      <div aria-hidden className="absolute inset-0 -z-10 bg-linear-to-t from-black/90 via-black/45 to-black/5" />

      {pct > 0 && (
        <span className="absolute left-2 top-2 -rotate-6 rounded-full bg-neutral-300 px-2.5 py-1 text-xs font-black text-neutral-900 shadow-md transition-transform duration-300 group-hover:rotate-0 motion-reduce:transition-none">
          -{pct}%
        </span>
      )}
      <span aria-hidden className="absolute right-2 top-2 grid size-8 place-items-center rounded-full bg-white/20 text-white backdrop-blur-sm">
        <Huella className="size-4 transition-transform duration-500 group-hover:rotate-12 motion-reduce:transition-none" />
      </span>

      <div className="p-3 sm:p-4">
        <p className="mb-1 inline-block rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-widest backdrop-blur-sm">¡Oferta!</p>
        <h3 className="line-clamp-2 text-sm font-bold leading-tight drop-shadow sm:text-base">{b.nombre}</h3>
        <div className="mt-2 flex flex-col items-start gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            {ahorro > 0 && <s className="block text-xs tabular-nums opacity-75">{money(antes!)}</s>}
            <span className="inline-block rounded-full bg-white px-3 py-1 text-base font-black tabular-nums text-accent shadow-md sm:text-lg">{money(b.precio_oferta)}</span>
          </div>
          <BotonCompartirOferta id_producto={b.id_producto} nombre={b.nombre} precio={money(b.precio_oferta)}
            className="!px-2 !py-1 text-xs border-white/40 bg-white/15 text-white backdrop-blur-sm hover:bg-white/25" />
        </div>
      </div>
    </article>
  );
}
