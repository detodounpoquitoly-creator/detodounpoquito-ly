"use client";
import { useMemo, useState, useRef, useEffect } from "react";

export type ProductoBuscable = {
  id_producto: number;
  codigo_interno?: string | null;
  nombre: string;
  categoria?: string | null;
  estado?: string | null;
};

// Búsqueda sin tildes ni mayúsculas, por palabras en cualquier orden ("pinos walker" → "Walker Pinos").
export const sinTildes = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
export const coincidePalabras = (texto: string, q: string) => {
  const palabras = sinTildes(q.trim()).split(/\s+/).filter(Boolean);
  const t = sinTildes(texto);
  return palabras.length > 0 && palabras.every((w) => t.includes(w));
};

const btn = "rounded-md border border-line px-3 py-1.5 text-xs font-semibold hover:bg-hover disabled:opacity-40";
const inputCls = "w-full rounded-md border border-line bg-panel px-3 py-2 text-sm outline-none focus:border-accent";

export default function BuscadorProducto<P extends ProductoBuscable>({
  productos,
  onSelect,
  className = "",
  placeholder = "Buscar producto por nombre o código…",
}: {
  productos: P[];
  onSelect: (p: P | null) => void;
  className?: string;
  placeholder?: string;
}) {
  const [q, setQ] = useState("");
  const [seleccionado, setSeleccionado] = useState<P | null>(null);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const resultados = useMemo(() => {
    if (q.trim().length < 2) return [];
    return productos
      .filter((p) => coincidePalabras(`${p.nombre} ${p.codigo_interno ?? ""} ${p.categoria ?? ""}`, q))
      .sort((a, b) => Number(a.estado === "INACTIVO") - Number(b.estado === "INACTIVO"))
      .slice(0, 15);
  }, [q, productos]);

  useEffect(() => {
    function handle(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", handle);
    return () => document.removeEventListener("mousedown", handle);
  }, []);

  function elegir(p: P) {
    setSeleccionado(p);
    setQ(p.nombre);
    setOpen(false);
    onSelect(p);
  }

  function limpiar() {
    setSeleccionado(null);
    setQ("");
    onSelect(null);
  }

  return (
    <div ref={ref} className={"relative " + className}>
      <div className="flex gap-2">
        <input
          className={inputCls}
          placeholder={placeholder}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setSeleccionado(null);
            onSelect(null);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
        />
        {seleccionado && (
          <button className={btn} onClick={limpiar} type="button">
            ✕
          </button>
        )}
      </div>
      {seleccionado && (
        <p className="mt-1 text-xs text-muted">
          ✓ {[seleccionado.codigo_interno, seleccionado.categoria ?? "Sin categoría"].filter(Boolean).join(" · ")}
        </p>
      )}
      {open && resultados.length > 0 && (
        <ul className="absolute z-20 mt-1 max-h-80 w-full overflow-y-auto rounded-md border border-line bg-panel shadow-lg">
          {resultados.map((p) => (
            <li key={p.id_producto}>
              <button
                type="button"
                className="w-full px-3 py-2 text-left text-sm hover:bg-hover"
                onMouseDown={() => elegir(p)}
              >
                <span className="font-semibold">{p.nombre}</span>
                <span className="ml-2 text-xs text-muted">
                  {[p.codigo_interno, p.categoria ?? "—"].filter(Boolean).join(" · ")}{p.estado === "INACTIVO" ? " · inactivo" : ""}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {open && q.trim().length >= 2 && resultados.length === 0 && (
        <p className="absolute z-20 mt-1 w-full rounded-md border border-line bg-panel px-3 py-2 text-sm text-muted shadow-lg">Sin resultados.</p>
      )}
    </div>
  );
}
