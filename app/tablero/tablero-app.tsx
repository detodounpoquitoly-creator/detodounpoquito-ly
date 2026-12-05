"use client";

import Link from "next/link";
import { ArrowUpRight, Boxes, Camera, LogOut, ShoppingCart, Store, Users, type LucideIcon } from "lucide-react";
import ThemeToggle from "@/components/theme-toggle";

export type BaldosaKey = "usuarios" | "deposito" | "mostrador" | "comprobante";

export type Baldosa = {
  key: BaldosaKey;
  href: string;
  label: string;
  descripcion: string;
};

const ICONOS: Record<BaldosaKey, LucideIcon> = {
  usuarios: Users,
  deposito: Boxes,
  mostrador: ShoppingCart,
  comprobante: Camera,
};

// Blanco y gris para todas; el acento queda para la del mostrador (la más usada).
const TONOS: Record<BaldosaKey, string> = {
  usuarios: "bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900",
  deposito: "bg-neutral-200 text-neutral-800 dark:bg-neutral-800 dark:text-neutral-100",
  mostrador: "bg-accent text-accent-fg",
  comprobante: "bg-neutral-200 text-neutral-800 dark:bg-neutral-800 dark:text-neutral-100",
};

export default function TableroApp({
  baldosas,
  nombre,
  rol,
  modoInterno,
}: {
  baldosas: Baldosa[];
  nombre: string;
  rol: string;
  modoInterno: boolean;
}) {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-6xl flex-col px-5 py-6 sm:px-8">
      <header className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-muted">De Todo Un Poquito</p>
          <h1 className="mt-1 text-2xl font-bold sm:text-3xl">Tablero</h1>
          <p className="mt-1 text-sm text-muted">{nombre} · {rol}</p>
        </div>
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <form action="/auth/salir" method="post">
            <button aria-label="Salir" className="grid size-9 place-items-center rounded-lg border border-line bg-panel hover:bg-hover">
              <LogOut size={16} />
            </button>
          </form>
        </div>
      </header>

      <main className="flex flex-1 items-center py-8 sm:py-10">
        <div className="w-full [perspective:1600px]">
          {baldosas.length === 0 ? (
            <p className="rounded-2xl border border-line bg-panel p-6 text-sm text-muted">
              Todavía no tenés accesos habilitados. Pedile al administrador que te los active.
            </p>
          ) : (
          /* En la compu se inclina tipo isométrico; en el celular queda derecho, con relieve. */
          <div className="grid gap-4 sm:grid-cols-2 md:[transform:rotateX(12deg)_rotateY(-8deg)] md:[transform-style:preserve-3d] lg:grid-cols-4">
            {baldosas.map((b) => {
              const Icono = ICONOS[b.key];
              return (
                <Link
                  key={b.key}
                  href={b.href}
                  className="group relative flex min-h-44 flex-col justify-between rounded-3xl border border-line bg-panel p-5 shadow-[0_18px_40px_-22px_rgba(0,0,0,0.45)] transition duration-300 ease-out hover:-translate-y-1 hover:shadow-[0_30px_60px_-24px_rgba(0,0,0,0.55)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent motion-reduce:transition-none"
                >
                  <div className="flex items-start justify-between">
                    <span className={`grid size-12 place-items-center rounded-2xl ${TONOS[b.key]}`}>
                      <Icono size={24} />
                    </span>
                    <ArrowUpRight
                      size={18}
                      className="text-muted transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-accent"
                    />
                  </div>
                  <div>
                    <p className="text-lg font-bold">{b.label}</p>
                    <p className="mt-0.5 text-sm text-muted">{b.descripcion}</p>
                  </div>
                </Link>
              );
            })}
          </div>
          )}
        </div>
      </main>

      <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4 text-sm">
        <Link
          href={modoInterno ? "/?tienda=1" : "/"}
          className="flex items-center gap-2 text-muted hover:text-fg"
        >
          <Store size={16} /> Ir a la tienda
        </Link>
        <p className="text-xs text-muted">Copia interna · DTup</p>
      </footer>
    </div>
  );
}
