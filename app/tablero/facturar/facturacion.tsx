"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { ArrowLeft, RefreshCw, Receipt, ShoppingCart } from "lucide-react";
import Caja from "../mostrador/caja";

type Movimiento = { id: number; hora: string; importe: number; nota: string | null; usuario: string | null };

// Web app de Apps Script (vista facturab). Se embebe en un iframe: el proyecto envía
// XFrameOptionsMode.ALLOWALL, así que carga sin problema dentro del tablero.
const URL_FACTURAB =
  "https://script.google.com/macros/s/AKfycbxCVw6koUZMclow47gXbzeTPWBYlHaHmK6AApmTW1fFOdxpis9AbKfeWDmVlKcyq-hV/exec?vista=facturab";

export default function Facturacion({
  fecha,
  fondoInicial,
  movimientos,
  nombre,
  admin,
  faltaMigracion,
}: {
  fecha: string;
  fondoInicial: number;
  movimientos: Movimiento[];
  nombre: string;
  admin: boolean;
  faltaMigracion: boolean;
}) {
  const [pestana, setPestana] = useState<"facturar" | "mostrador">("facturar");
  const [recarga, setRecarga] = useState(0);
  const iframeRef = useRef<HTMLIFrameElement>(null);

  // Pide al iframe (vista facturab de Apps Script) que baje el CSV por API.
  // HtmlService anida el contenido en dos marcos googleusercontent dentro del marco
  // de script.google.com: se manda a todos los niveles hasta llegar al que escucha.
  function bajar(accion: "mp" | "clover") {
    const raiz = iframeRef.current?.contentWindow;
    if (!raiz) return;
    const msg = { dtup: "bajar", accion };
    const broadcast = (win: Window, prof: number) => {
      if (prof > 4) return;
      try {
        win.postMessage(msg, "*");
      } catch {
        /* marco inaccesible */
      }
      try {
        for (let i = 0; i < win.frames.length; i++) broadcast(win.frames[i], prof + 1);
      } catch {
        /* sin acceso a los hijos */
      }
    };
    broadcast(raiz, 0);
  }

  // PC: las dos columnas juntas (lg:block manda). Móvil/tableta: solo la pestaña activa.
  const verFacturar = `${pestana === "facturar" ? "block" : "hidden"} lg:block`;
  const verMostrador = `${pestana === "mostrador" ? "block" : "hidden"} lg:block`;

  const tab = (clave: "mostrador" | "facturar", texto: string) => (
    <button
      type="button"
      key={clave}
      onClick={() => setPestana(clave)}
      aria-pressed={pestana === clave}
      className={`h-11 rounded-xl border border-line text-sm font-semibold transition ${
        pestana === clave ? "bg-fg text-panel" : "bg-panel hover:bg-hover"
      }`}
    >
      {clave === "mostrador" ? <ShoppingCart size={15} className="mr-1.5 inline align-[-2px]" /> : null}
      {texto}
    </button>
  );

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[1500px] flex-col px-4 py-4 sm:px-6">
      <header className="flex items-center justify-between gap-3">
        <Link href="/tablero" className="flex items-center gap-2 text-sm text-muted hover:text-fg">
          <ArrowLeft size={16} /> Tablero
        </Link>
        <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-muted">Mostrador · Facturar</p>
      </header>

      <nav className="mt-4 grid grid-cols-2 gap-2 lg:hidden" aria-label="Secciones de la pantalla">
        {tab("mostrador", "Mostrador")}
        {tab("facturar", "Facturar")}
      </nav>

      <main className="mt-4 grid flex-1 items-start gap-4 lg:grid-cols-2">
        {/* ── Columna izquierda: facturación (Mercado Pago / Clover) ── */}
        <section className={verFacturar} aria-label="Facturación">
          <div className="flex h-9 items-center justify-between gap-3">
            <p className="flex items-center gap-1.5 text-sm font-semibold">
              <Receipt size={15} /> Facturación
            </p>
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => bajar("mp")}
                className="rounded-lg border border-line bg-panel px-2.5 py-1.5 text-xs font-semibold hover:bg-hover"
              >
                MERCADO PAGO
              </button>
              <button
                type="button"
                onClick={() => bajar("clover")}
                className="rounded-lg border border-line bg-panel px-2.5 py-1.5 text-xs font-semibold hover:bg-hover"
              >
                CLOVER
              </button>
              <button
                type="button"
                onClick={() => setRecarga((n) => n + 1)}
                className="flex items-center gap-1.5 rounded-lg border border-line bg-panel px-2.5 py-1.5 text-xs font-semibold hover:bg-hover"
              >
                <RefreshCw size={13} /> RECARGAR
              </button>
            </div>
          </div>
          <iframe
            ref={iframeRef}
            key={recarga}
            src={URL_FACTURAB}
            title="Facturación ARCA · Mercado Pago y Clover"
            className="mt-2 h-[68vh] w-full rounded-2xl border border-line bg-panel lg:h-[calc(100dvh-150px)]"
          />
          <p className="mt-2 text-center text-[11px] text-muted">
            Emisión en ARCA desde el módulo fiscal · sin PDF ni adjunto si PAGOS_SIN_PDF está activo.
          </p>
        </section>

        {/* ── Columna derecha: la caja del día (misma que /tablero/mostrador) ── */}
        <section className={verMostrador} aria-label="Caja">
          <Caja
            fecha={fecha}
            fondoInicial={fondoInicial}
            movimientos={movimientos}
            nombre={nombre}
            admin={admin}
            faltaMigracion={faltaMigracion}
            compacta
            ocultarVolver
          />
        </section>
      </main>
    </div>
  );
}
