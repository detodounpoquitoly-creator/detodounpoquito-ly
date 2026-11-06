"use client";
import { useEffect, useState } from "react";
import { X, Sparkles } from "lucide-react";
import { SECCIONES_TIENDA, SECCION_FRACCIONADOS } from "@/lib/secciones-tienda";

// Conteos por sección: "" = todos los productos; cada key de sección; SECCION_FRACCIONADOS.
export type Conteos = Record<string, number>;

const MASCOTAS = ["perro", "gato", "otros"];
const POR_MASCOTA = SECCIONES_TIENDA.filter((s) => MASCOTAS.includes(s.key));
// Fraccionados va primero en "Más productos"; el resto sale de lib/secciones-tienda.ts.
const MAS = [
  { key: SECCION_FRACCIONADOS, nombre: "Fraccionados", icono: "⚖️" },
  ...SECCIONES_TIENDA.filter((s) => !MASCOTAS.includes(s.key)),
];

function Grupo({ titulo, abierto, onToggle, children }: { titulo: string; abierto: boolean; onToggle: () => void; children: React.ReactNode }) {
  return (
    <div className="border-t border-line pt-2">
      <button type="button" aria-expanded={abierto} onClick={onToggle}
        className="flex w-full items-center justify-between py-1.5 text-xs font-bold uppercase tracking-[0.15em] text-muted transition-colors hover:text-accent">
        {titulo}
        <span aria-hidden className={`transition-transform duration-300 ${abierto ? "rotate-180" : ""}`}>▾</span>
      </button>
      <div inert={!abierto} className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out ${abierto ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}>
        <div className="overflow-hidden">
          <div className="flex flex-col gap-1 pb-2">{children}</div>
        </div>
      </div>
    </div>
  );
}

function Item({ activo, onClick, icono, nombre, n }: { activo: boolean; onClick: () => void; icono: string; nombre: string; n: number }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={activo}
      className={`flex items-center gap-2 rounded-lg px-3 py-2 text-left text-sm transition-all duration-200 active:scale-95 ${activo ? "bg-accent font-semibold text-accent-fg shadow-md shadow-accent/20" : "hover:bg-hover"}`}>
      <span aria-hidden className="text-base leading-none">{icono}</span>
      <span className="flex-1">{nombre}</span>
      <span className={`text-xs tabular-nums ${activo ? "opacity-90" : "text-muted"}`}>{n}</span>
    </button>
  );
}

export default function PanelLateral({ seccion, onSeccion, conteos, abiertoMovil, onCerrarMovil, onAsistente }: {
  seccion: string;
  onSeccion: (key: string) => void;
  conteos: Conteos;
  abiertoMovil: boolean;
  onCerrarMovil: () => void;
  onAsistente: () => void;
}) {
  const [gMascota, setGMascota] = useState(true);
  const [gMas, setGMas] = useState(true);

  // En el celular: Esc cierra el cajón y el fondo no se mueve mientras está abierto.
  useEffect(() => {
    if (!abiertoMovil) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onCerrarMovil(); };
    document.addEventListener("keydown", esc);
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", esc); document.body.style.overflow = ""; };
  }, [abiertoMovil, onCerrarMovil]);

  const elegir = (key: string) => { onSeccion(key); onCerrarMovil(); };
  const contenido = (
    <>
      <button type="button" onClick={onAsistente}
        className="mb-3 flex w-full items-center justify-center gap-2 rounded-xl bg-accent px-3 py-2.5 text-sm font-semibold text-accent-fg transition-transform duration-200 hover:-translate-y-0.5 active:scale-95">
        <Sparkles size={16} aria-hidden />Ayudame a elegir
      </button>
      <div className="flex flex-col gap-1">
        <Item activo={seccion === ""} onClick={() => elegir("")} icono="✨" nombre="Todas" n={conteos[""] ?? 0} />
      </div>
      <Grupo titulo="Por mascota" abierto={gMascota} onToggle={() => setGMascota((v) => !v)}>
        {POR_MASCOTA.map((s) => (
          <Item key={s.key} activo={seccion === s.key} onClick={() => elegir(s.key)} icono={s.icono} nombre={s.nombre} n={conteos[s.key] ?? 0} />
        ))}
      </Grupo>
      <Grupo titulo="Más productos" abierto={gMas} onToggle={() => setGMas((v) => !v)}>
        {MAS.map((s) => (
          <Item key={s.key} activo={seccion === s.key} onClick={() => elegir(s.key)} icono={s.icono} nombre={s.nombre} n={conteos[s.key] ?? 0} />
        ))}
      </Grupo>
    </>
  );

  return (
    <>
      {/* Escritorio: columna fija a la izquierda, siempre visible */}
      <aside aria-label="Secciones de la tienda" className="hidden lg:sticky lg:top-6 lg:block lg:w-60 lg:shrink-0 lg:self-start">
        <div className="rounded-2xl border border-line bg-panel/80 p-3 backdrop-blur lg:p-4">{contenido}</div>
      </aside>

      {/* Celular: cajón que se abre desde la izquierda */}
      {abiertoMovil && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button type="button" aria-label="Cerrar menú" onClick={onCerrarMovil} className="absolute inset-0 bg-black/50" />
          <aside aria-label="Secciones de la tienda" className="dtup-deslizar absolute inset-y-0 left-0 flex w-72 max-w-[85%] flex-col overflow-y-auto bg-bg p-4 shadow-xl">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-lg font-bold">Categorías</h2>
              <button type="button" aria-label="Cerrar menú" onClick={onCerrarMovil}><X size={20} /></button>
            </div>
            {contenido}
          </aside>
        </div>
      )}
    </>
  );
}
