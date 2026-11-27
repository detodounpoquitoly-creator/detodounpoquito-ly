"use client";
import { useEffect, useState } from "react";
import { X, Sparkles } from "lucide-react";
import { SECCIONES_PANEL, keysTiendaActivas, type SeccionPanel, type SeccionTienda } from "@/lib/secciones-tienda";
import { useColumnas } from "@/lib/use-columnas";

// Conteos por sección: "" = todos los productos; cada key de sección; SECCION_FRACCIONADOS.
export type Conteos = Record<string, number>;

function Item({ activo, onClick, icono, nombre, n, sub = false }: { activo: boolean; onClick: () => void; icono: string; nombre: string; n: number; sub?: boolean }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={activo}
      className={`flex items-center gap-2 rounded-lg py-2 pr-3 text-left transition-all duration-200 active:scale-95 ${sub ? "pl-8 text-[13px]" : "px-3 text-sm"} ${activo ? "bg-accent font-semibold text-accent-fg shadow-md shadow-accent/20" : "hover:bg-hover"}`}>
      <span aria-hidden className={`${sub ? "text-sm" : "text-base"} leading-none`}>{icono}</span>
      <span className="flex-1">{nombre}</span>
      <span className={`text-xs tabular-nums ${activo ? "opacity-90" : "text-muted"}`}>{n}</span>
    </button>
  );
}

// Sección con subsecciones (acordeón): click abre/cierra los subs; click en un sub navega.
function SeccionConSubs({
  seccion, onSeccion, conteos, s, abiertos, toggleSubs, activas,
}: {
  activas: string[];
  seccion: string;
  onSeccion: (key: string) => void;
  conteos: Conteos;
  s: SeccionPanel;
  abiertos: Set<string>;
  toggleSubs: (key: string) => void;
}) {
  const abierto = abiertos.has(s.key);
  return (
    <div key={s.key} className="flex flex-col gap-1">
      {s.key === "hogar" && <p className="mt-2 px-3 text-[11px] font-bold uppercase tracking-[0.15em] text-muted">Limpieza y entorno</p>}
      <button type="button" onClick={() => toggleSubs(s.key)} aria-expanded={abierto}
        className="flex items-center gap-2 rounded-lg py-2 pr-3 text-left transition-all duration-200 active:scale-95 px-3 text-sm hover:bg-hover">
        <span aria-hidden className="text-base leading-none">{abierto ? "▾" : "▸"}</span>
        <span aria-hidden className="text-base leading-none">{s.icono}</span>
        <span className="flex-1">{s.nombre}</span>
        <span className={`text-xs tabular-nums ${seccion === s.key ? "opacity-90" : "text-muted"}`}>{conteos[s.key] ?? 0}</span>
      </button>
      {abierto && s.subs?.filter((sub) => activas.includes(sub.key)).map((sub) => (
        <Item key={sub.key} activo={seccion === sub.key} onClick={() => onSeccion(sub.key)} icono={sub.icono} nombre={sub.nombre} n={conteos[sub.key] ?? 0} sub />
      ))}
    </div>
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
  // En el celular: Esc cierra el cajón y el fondo no se mueve mientras está abierto.
  useEffect(() => {
    if (!abiertoMovil) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onCerrarMovil(); };
    document.addEventListener("keydown", esc);
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", esc); document.body.style.overflow = ""; };
  }, [abiertoMovil, onCerrarMovil]);

  const elegir = (key: string) => { onSeccion(key); onCerrarMovil(); };
  // Ly: el panel de secciones se arma en el Laboratorio (mismo mecanismo que las grillas).
  const { columnas } = useColumnas("tienda");
  const activas: string[] = keysTiendaActivas(columnas.map((c) => c.key));
  const defs = new Map<string, SeccionPanel | SeccionTienda>([]);
  const keysSub = new Set<string>();
  for (const s of SECCIONES_PANEL) {
    defs.set(s.key, s);
    if (s.subs) {
      for (const x of s.subs) { defs.set(x.key, x); keysSub.add(x.key); }
    }
  }
  // Estado del acordeón: qué secciones con subs están abiertas.
  const [abiertos, setAbiertos] = useState<Set<string>>(new Set());
  const toggleSubs = (key: string) => setAbiertos((prev) => {
    const n = new Set(prev);
    if (n.has(key)) n.delete(key); else n.add(key);
    return n;
  });

  const contenido = (
    <>
      <button type="button" onClick={onAsistente}
        className="mb-3 flex w-full items-center justify-center gap-2 rounded-xl bg-accent px-3 py-2.5 text-sm font-semibold text-accent-fg transition-transform duration-200 hover:-translate-y-0.5 active:scale-95">
        <Sparkles size={16} aria-hidden />Ayudame a elegir
      </button>
      <div className="flex flex-col gap-1">
        {activas.includes("todas") && <Item activo={seccion === ""} onClick={() => elegir("")} icono="✨" nombre="Todas" n={conteos[""] ?? 0} />}
        {/* Las subsecciones se dibujan solo dentro de su acordeón, no sueltas. */}
        {activas.filter((k) => k !== "todas" && !keysSub.has(k)).map((k) => {
          const d = defs.get(k);
          if (!d) return null;
          // Las secciones con subs se renderizan como acordeón.
          if ("subs" in d && d.subs && d.subs.length > 0) {
            return <SeccionConSubs key={k} activas={activas} seccion={seccion} onSeccion={elegir} conteos={conteos} s={d} abiertos={abiertos} toggleSubs={toggleSubs} />;
          }
          return (
            <div key={k} className="flex flex-col gap-1">
              {k === "hogar" && <p className="mt-2 px-3 text-[11px] font-bold uppercase tracking-[0.15em] text-muted">Limpieza y entorno</p>}
              <Item activo={seccion === k} onClick={() => elegir(k)} icono={d.icono} nombre={d.nombre} n={conteos[k] ?? 0} />
            </div>
          );
        })}
      </div>
    </>
  );

  return (
    <>
      {/* Escritorio: columna fija a la izquierda, siempre visible */}
      <aside aria-label="Secciones de la tienda" className="hidden lg:sticky lg:top-6 lg:block lg:w-60 lg:shrink-0 lg:self-start">
        <div className="max-h-[calc(100vh-1.5rem)] overflow-y-auto rounded-2xl border border-line bg-panel/80 p-3 backdrop-blur lg:p-4">{contenido}</div>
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
