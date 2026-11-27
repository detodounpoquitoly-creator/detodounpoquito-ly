import Link from "next/link";
import { unstable_cache } from "next/cache";
import { createClient } from "@supabase/supabase-js";
import { SUPABASE_KEY } from "@/lib/supabase/key";
import { NEGOCIO, PAGINAS_LEGALES, direccionCompleta } from "@/lib/negocio";

// Redes de Panel > Apariencia (configuracion es de lectura pública: cliente anónimo, sin service role).
// Se guarda 5 minutos para no consultar la base en cada visita ni volver dinámicas las páginas estáticas.
const redesDeApariencia = unstable_cache(async () => {
  let facebook: string = NEGOCIO.facebook, instagram: string = NEGOCIO.instagram;
  try {
    const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, SUPABASE_KEY, { auth: { persistSession: false } });
    const { data } = await sb.from("configuracion").select("clave,valor").in("clave", ["facebook", "instagram"]);
    for (const r of data ?? []) {
      const v = String(r.valor ?? "").trim();
      if (!v.startsWith("https://")) continue;
      if (r.clave === "facebook") facebook = v;
      if (r.clave === "instagram") instagram = v;
    }
  } catch { /* se queda con los datos del código */ }
  return { facebook, instagram };
}, ["redes-pie-tienda"], { revalidate: 300 });

// Íconos de marca en SVG inline: lucide-react v1 ya no incluye íconos de Facebook/Instagram.
function IconoFacebook({ className = "size-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden className={className}>
      <path d="M13.5 21v-8h2.7l.4-3h-3.1V8.1c0-.9.25-1.5 1.55-1.5H17V3.9c-.3 0-1.3-.13-2.45-.13-2.43 0-4.1 1.48-4.1 4.2V10H7.8v3h2.65v8h3.05z" />
    </svg>
  );
}

function IconoInstagram({ className = "size-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" aria-hidden className={className}>
      <rect x="2.5" y="2.5" width="19" height="19" rx="5" />
      <circle cx="12" cy="12" r="4.2" />
      <circle cx="17.4" cy="6.7" r="0.9" fill="currentColor" stroke="none" />
    </svg>
  );
}

// Pie de la tienda pública: datos del negocio, redes y páginas legales.
export default async function PieTienda() {
    const { facebook, instagram } = await redesDeApariencia();
  const enlace = "hover:text-accent hover:underline";
  return (
    <footer className="mt-12 border-t border-line pt-8 text-sm text-muted">
      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
        <section aria-label="El negocio">
          <p className="font-semibold text-fg">{NEGOCIO.nombreComercial}</p>
          <p>{NEGOCIO.rubro}</p>
          <p className="mt-2">{direccionCompleta}</p>
        </section>
        <section aria-label="Horario">
          <p className="font-semibold text-fg">Horario de atención</p>
          {NEGOCIO.horario.map((h) => <p key={h.dias}>{h.dias}<br />{h.franjas}</p>)}
        </section>
        <section aria-label="Contacto">
          <p className="font-semibold text-fg">Contacto</p>
          <p>Teléfono: <a href={`tel:${NEGOCIO.telefonoLink}`} className={enlace}>{NEGOCIO.telefono}</a></p>
          <p>WhatsApp: <a href={`https://wa.me/${NEGOCIO.whatsapp}`} target="_blank" rel="noopener noreferrer" className={enlace}>{NEGOCIO.whatsappVisible}</a></p>
          <p className="mt-2 flex items-center gap-4">
            <a href={facebook} target="_blank" rel="noopener noreferrer" className={`inline-flex items-center gap-1.5 ${enlace}`}>
              <IconoFacebook /> Facebook
            </a>
            <a href={instagram} target="_blank" rel="noopener noreferrer" className={`inline-flex items-center gap-1.5 ${enlace}`}>
              <IconoInstagram /> Instagram
            </a>
          </p>
        </section>
        <nav aria-label="Información legal">
          <p className="font-semibold text-fg">Información</p>
          <ul className="space-y-1">
            {PAGINAS_LEGALES.map((p) => <li key={p.href}><Link href={p.href} className={enlace}>{p.titulo}</Link></li>)}
          </ul>
        </nav>
      </div>
      <p className="mt-6 text-center text-xs">© {new Date().getFullYear()} {NEGOCIO.nombreCorto} · {NEGOCIO.ubicacionPie}</p>
    </footer>
  );
}
