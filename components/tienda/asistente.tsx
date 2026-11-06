"use client";
import { useState } from "react";
import { SECCION_FRACCIONADOS } from "@/lib/secciones-tienda";
import type { Mascota } from "@/components/mascotas";

// Lo que el asistente le pide a la tienda: mismos filtros que ya existen.
export type Respuesta = { mascota: Mascota | null; seccion: string; precioMin: number | null; precioMax: number | null };
type Eleccion = { label: string; set: Partial<Respuesta> };

// Cada paso es un dato: para sumar o cambiar una pregunta alcanza con editar estas listas.
const PARA: Eleccion[] = [
  { label: "Perro 🐶", set: { mascota: "perro", seccion: "" } },
  { label: "Gato 🐱", set: { mascota: "gato", seccion: "" } },
  { label: "Otros animales 🐰", set: { mascota: null, seccion: "otros" } },
];
const QUE: Eleccion[] = [
  { label: "Todo", set: {} },
  { label: "Accesorios 🎀", set: { mascota: null, seccion: "accesorios" } },
  { label: "Fraccionados ⚖️", set: { mascota: null, seccion: SECCION_FRACCIONADOS } },
];
const PRESUPUESTO: Eleccion[] = [
  { label: "Cualquiera", set: { precioMin: null, precioMax: null } },
  { label: "Hasta $5.000", set: { precioMin: null, precioMax: 5000 } },
  { label: "$5.000 a $15.000", set: { precioMin: 5000, precioMax: 15000 } },
  { label: "Más de $15.000", set: { precioMin: 15000, precioMax: null } },
];
const PASOS: { titulo: string; opciones: Eleccion[]; opcional?: boolean }[] = [
  { titulo: "¿Para quién es la compra?", opciones: PARA },
  { titulo: "¿Qué necesitás?", opciones: QUE },
  { titulo: "¿Cuál es tu presupuesto?", opciones: PRESUPUESTO, opcional: true },
];

export default function Asistente({ onAplicar, onSaltar }: { onAplicar: (r: Respuesta) => void; onSaltar: () => void }) {
  const [paso, setPaso] = useState(0);
  const [elegidas, setElegidas] = useState<Eleccion[]>([]);
  const total = PASOS.length;

  const elegir = (e: Eleccion) => {
    const nuevas = [...elegidas.slice(0, paso), e];
    if (paso + 1 < total) {
      setElegidas(nuevas);
      setPaso(paso + 1);
      return;
    }
    const base: Respuesta = { mascota: null, seccion: "", precioMin: null, precioMax: null };
    onAplicar(nuevas.reduce<Respuesta>((acc, x) => ({ ...acc, ...x.set }), base));
  };

  const atras = () => {
    setPaso((p) => Math.max(0, p - 1));
    setElegidas((e) => e.slice(0, Math.max(0, paso - 1)));
  };

  const actual = PASOS[paso];
  return (
    <section aria-label="Asistente para elegir" className="mb-5 rounded-2xl border border-accent/40 bg-panel p-4 shadow-md shadow-accent/10">
      <div className="mb-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2" aria-label={`Paso ${paso + 1} de ${total}`}>
          {PASOS.map((_, i) => (
            <span key={i} aria-hidden className={`h-2 rounded-full transition-all duration-300 ${i <= paso ? "w-6 bg-accent" : "w-2 bg-line"}`} />
          ))}
        </div>
        <button type="button" onClick={onSaltar} className="text-xs text-muted hover:text-accent hover:underline">Saltar</button>
      </div>

      {/* key: cada paso entra con animación nueva */}
      <div key={paso} className="dtup-paso">
        <h2 className="mb-3 text-lg font-bold">{actual.titulo}</h2>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {actual.opciones.map((o) => (
            <button key={o.label} type="button" onClick={() => elegir(o)}
              className="rounded-xl border border-line bg-bg px-4 py-3 text-left text-sm font-semibold transition-all duration-200 hover:-translate-y-0.5 hover:border-accent hover:bg-accent/10 hover:shadow-md active:scale-95">
              {o.label}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-3 flex items-center justify-between text-xs text-muted">
        {paso > 0 ? <button type="button" onClick={atras} className="hover:text-accent hover:underline">← Volver</button> : <span />}
        {actual.opcional && (
          <button type="button" onClick={() => elegir({ label: "Cualquiera", set: {} })} className="hover:text-accent hover:underline">Omitir y ver resultados</button>
        )}
      </div>
    </section>
  );
}
