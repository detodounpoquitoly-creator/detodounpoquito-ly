"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowLeft, ArrowUpRight, Boxes, Camera, ListFilter, LogOut, Settings2, ShoppingCart, Store, type LucideIcon } from "lucide-react";
import ThemeToggle from "@/components/theme-toggle";
import ElegirCarga from "./elegir-carga";

export type BaldosaKey = "deposito" | "mostrador" | "sistema" | "comprobante" | "movimientos";

export type Baldosa = {
  key: BaldosaKey;
  href: string;
  label: string;
  descripcion: string;
};

type Prov = { id_proveedor: number; razon_social: string };

const ICONOS: Record<BaldosaKey, LucideIcon> = {
  deposito: Boxes,
  mostrador: ShoppingCart,
  sistema: Settings2,
  comprobante: Camera,
  movimientos: ListFilter,
};

// Blanco, gris y negro: el mostrador va en negro por ser el de uso diario.
const TONOS: Record<BaldosaKey, string> = {
  deposito: "bg-neutral-200 text-neutral-800 dark:bg-neutral-800 dark:text-neutral-100",
  mostrador: "bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900",
  sistema: "bg-neutral-200 text-neutral-800 dark:bg-neutral-800 dark:text-neutral-100",
  comprobante: "bg-neutral-200 text-neutral-800 dark:bg-neutral-800 dark:text-neutral-100",
  movimientos: "bg-neutral-200 text-neutral-800 dark:bg-neutral-800 dark:text-neutral-100",
};

// Misma apariencia para el Link y para el botón que abre el cartel.
const BALDOSA = "group relative flex min-h-44 w-full flex-col justify-between rounded-3xl border border-line bg-panel p-5 text-left shadow-[0_18px_40px_-22px_rgba(0,0,0,0.45)] transition duration-300 ease-out hover:-translate-y-1 hover:shadow-[0_30px_60px_-24px_rgba(0,0,0,0.55)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-fg motion-reduce:transition-none touch-manipulation";

export default function TableroApp({
  baldosas,
  nombre,
  rol,
  modoInterno,
  proveedores,
  titulo = "Tablero",
  volver,
}: {
  titulo?: string;
  /** Si viene, el encabezado muestra «← Tablero» (pantallas de segundo nivel como Sistema). */
  volver?: string;
  baldosas: Baldosa[];
  nombre: string;
  rol: string;
  modoInterno: boolean;
  proveedores: Prov[];
}) {
  // «Cargar comprobante» no navega directo: abre el cartel para elegir tipo, proveedor y cámara/archivo.
  const [elegirCarga, setElegirCarga] = useState(false);

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-6xl flex-col px-5 py-6 sm:px-8">
      <header className="flex items-start justify-between gap-3">
        <div>
          {volver ? (
            <Link href={volver} className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-[0.22em] text-muted hover:text-fg">
              <ArrowLeft size={12} /> Tablero
            </Link>
          ) : (
            <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-muted">De Todo Un Poquito</p>
          )}
          <h1 className="mt-1 text-2xl font-bold sm:text-3xl">{titulo}</h1>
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
          <div className="grid gap-4 sm:grid-cols-2 md:[transform:rotateX(12deg)_rotateY(-8deg)] md:[transform-style:preserve-3d] lg:grid-cols-3">
            {baldosas.map((b) => {
              const Icono = ICONOS[b.key];
              const contenido = (
                <>
                  <div className="flex items-start justify-between">
                    <span className={`grid size-12 place-items-center rounded-2xl ${TONOS[b.key]}`}>
                      <Icono size={24} />
                    </span>
                    <ArrowUpRight
                      size={18}
                      className="text-muted transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-fg"
                    />
                  </div>
                  <div>
                    <p className="text-lg font-bold">{b.label}</p>
                    <p className="mt-0.5 text-sm text-muted">{b.descripcion}</p>
                  </div>
                </>
              );

              if (b.key === "comprobante") {
                return (
                  <button key={b.key} type="button" onClick={() => setElegirCarga(true)} aria-haspopup="dialog" className={BALDOSA}>
                    {contenido}
                  </button>
                );
              }
              return (
                <Link key={b.key} href={b.href} className={BALDOSA}>
                  {contenido}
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

      {/* Fuera del contenedor 3D: el position: fixed del cartel no debe heredar la inclinación. */}
      {elegirCarga && <ElegirCarga proveedores={proveedores} onCerrar={() => setElegirCarga(false)} />}
    </div>
  );
}
