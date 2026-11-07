"use client";
import { useEffect, useState } from "react";
import { CARRITO_KEY } from "@/lib/crecimiento";

// Cantidad de productos distintos en el carrito guardado en el navegador.
const contar = () => {
  try {
    const c = JSON.parse(localStorage.getItem(CARRITO_KEY) || "{}") as Record<string, string>;
    return Object.values(c).filter((v) => Number(v) > 0).length;
  } catch { return 0; }
};

// Carrito de la cabecera: el perrito mueve la cola cuando hay productos. Al tocarlo abre el carrito de la tienda.
export default function CarritoCabecera() {
  const [n, setN] = useState(0);
  useEffect(() => {
    const sync = () => setN(contar());
    sync();
    window.addEventListener("dtup-carrito-cambio", sync);
    window.addEventListener("storage", sync);
    return () => { window.removeEventListener("dtup-carrito-cambio", sync); window.removeEventListener("storage", sync); };
  }, []);
  return (
    <button type="button" onClick={() => window.dispatchEvent(new Event("dtup-abrir-carrito"))} aria-label={`Carrito, ${n} productos`}
      className="relative flex shrink-0 items-center gap-1 rounded-lg border border-line px-2 py-1 text-sm hover:bg-hover">
      {/* Carrito con una huella en el canasto; se sacude cuando hay productos. */}
      <span className={`grid place-items-center ${n > 0 ? "dtup-meneo" : ""}`}>
        <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M2.5 3.5h2.3l2.3 10.4a1.6 1.6 0 0 0 1.6 1.3h8.4a1.6 1.6 0 0 0 1.6-1.2l1.8-7.6H6.2" />
          <circle cx="9.5" cy="19.6" r="1.5" />
          <circle cx="17.5" cy="19.6" r="1.5" />
          <ellipse cx="12.6" cy="12.6" rx="2.1" ry="1.7" fill="currentColor" stroke="none" />
          <circle cx="10.4" cy="9.6" r="0.9" fill="currentColor" stroke="none" />
          <circle cx="12.6" cy="8.6" r="0.9" fill="currentColor" stroke="none" />
          <circle cx="14.8" cy="9.6" r="0.9" fill="currentColor" stroke="none" />
        </svg>
      </span>
      <span>Carrito</span>
      {n > 0 && <span key={n} className="dtup-pop grid size-5 place-items-center rounded-full bg-accent text-xs text-accent-fg">{n}</span>}
    </button>
  );
}
