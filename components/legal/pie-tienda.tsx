import Link from "next/link";
import { NEGOCIO, PAGINAS_LEGALES, direccionCompleta } from "@/lib/negocio";

// Pie de la tienda pública: datos del negocio, redes, CUIT y páginas legales.
export default function PieTienda() {
  const enlace = "hover:text-accent hover:underline";
  return (
    <footer className="mt-12 border-t border-line pt-8 text-sm text-muted">
      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
        <section aria-label="El negocio">
          <p className="font-semibold text-fg">{NEGOCIO.nombreComercial}</p>
          <p>{NEGOCIO.rubro}</p>
          <p className="mt-2">{direccionCompleta}</p>
          <p className="mt-2">Razón social: {NEGOCIO.razonSocial}<br />CUIT {NEGOCIO.cuit}</p>
        </section>
        <section aria-label="Horario">
          <p className="font-semibold text-fg">Horario de atención</p>
          {NEGOCIO.horario.map((h) => <p key={h.dias}>{h.dias}<br />{h.franjas}</p>)}
        </section>
        <section aria-label="Contacto">
          <p className="font-semibold text-fg">Contacto</p>
          <p>Teléfono: <a href={`tel:${NEGOCIO.telefonoLink}`} className={enlace}>{NEGOCIO.telefono}</a></p>
          <p>WhatsApp: <a href={`https://wa.me/${NEGOCIO.whatsapp}`} target="_blank" rel="noopener noreferrer" className={enlace}>{NEGOCIO.whatsappVisible}</a></p>
          <p className="mt-2 flex gap-4">
            <a href={NEGOCIO.facebook} target="_blank" rel="noopener noreferrer" className={enlace}>Facebook</a>
            <a href={NEGOCIO.instagram} target="_blank" rel="noopener noreferrer" className={enlace}>Instagram</a>
          </p>
        </section>
        <nav aria-label="Información legal">
          <p className="font-semibold text-fg">Información</p>
          <ul className="space-y-1">
            {PAGINAS_LEGALES.map((p) => <li key={p.href}><Link href={p.href} className={enlace}>{p.titulo}</Link></li>)}
          </ul>
        </nav>
      </div>
      <p className="mt-6 text-center text-xs">© {new Date().getFullYear()} {NEGOCIO.nombreComercial} · {NEGOCIO.ciudad}</p>
    </footer>
  );
}
