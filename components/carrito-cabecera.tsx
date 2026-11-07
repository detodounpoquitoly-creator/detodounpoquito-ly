"use client";
import { useEffect, useState } from "react";
import { CARRITO_KEY } from "@/lib/crecimiento";
import { Perrito } from "@/components/mascotas";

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
      <span className="mascota" data-activo={n > 0 ? true : undefined}><Perrito className="h-8 w-10" /></span>
      <span>Carrito</span>
      {n > 0 && <span key={n} className="dtup-pop grid size-5 place-items-center rounded-full bg-accent text-xs text-accent-fg">{n}</span>}
    </button>
  );
}
