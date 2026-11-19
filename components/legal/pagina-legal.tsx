import Link from "next/link";
import type { ReactNode } from "react";
import ThemeToggle from "@/components/theme-toggle";
import PieTienda from "@/components/legal/pie-tienda";

// Estructura común de las páginas legales. `borrador` deja a la vista que el texto está por revisar.
export default function PaginaLegal({ titulo, actualizado, children }: { titulo: string; actualizado: string; children: ReactNode }) {
  return (
    <div className="mx-auto max-w-3xl px-4 pb-16">
      <header className="flex items-center justify-between py-5">
        <Link href="/" className="text-lg font-bold">De Todo Un <span className="text-accent">Poquito</span></Link>
        <ThemeToggle />
      </header>
      <main>
        <h1 className="text-2xl font-bold tracking-tight">{titulo}</h1>
        <p className="mt-1 text-xs text-muted">Última actualización: {actualizado}</p>
        <p role="note" className="mt-4 rounded-lg border border-line bg-panel p-3 text-sm">
          <strong>Borrador a revisar.</strong> Este texto es una primera versión pensada para que el negocio la complete y la valide con un profesional antes de darla por definitiva.
        </p>
        <div className="mt-6 space-y-4 text-sm leading-relaxed [&_h2]:mt-8 [&_h2]:text-lg [&_h2]:font-semibold [&_ul]:list-disc [&_ul]:space-y-1 [&_ul]:pl-5 [&_a]:underline [&_a:hover]:text-accent">
          {children}
        </div>
      </main>
      <PieTienda />
    </div>
  );
}
