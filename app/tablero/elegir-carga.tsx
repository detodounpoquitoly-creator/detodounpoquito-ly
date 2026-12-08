"use client";

// Cartel de "Cargar comprobante" del tablero: tipo de documento, proveedor y de dónde sale el archivo.
// Pensado para tablet y all-in-one táctil: controles grandes, sin hover obligatorio y con la estética del tablero.
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Camera, FolderOpen, HardDrive, X } from "lucide-react";

type Prov = { id_proveedor: number; razon_social: string };

const OPCION = "flex min-h-32 flex-col items-start justify-between gap-3 rounded-3xl border border-line bg-panel p-4 text-left transition duration-200 ease-out hover:-translate-y-0.5 hover:bg-hover active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-fg disabled:pointer-events-none disabled:opacity-40 motion-reduce:transition-none touch-manipulation";
const TIPO = "flex min-h-14 flex-col justify-center rounded-2xl border px-3 py-2 text-left text-sm font-semibold transition active:scale-[0.99] touch-manipulation";

export default function ElegirCarga({ proveedores, onCerrar }: { proveedores: Prov[]; onCerrar: () => void }) {
  const router = useRouter();
  const [tipo, setTipo] = useState<"comprobante" | "lista">("comprobante");
  const [prov, setProv] = useState("");
  // Aviso al tocar un botón sin proveedor: el origen se elige primero, el proveedor después.
  const [avisoProv, setAvisoProv] = useState(false);
  const primerBoton = useRef<HTMLButtonElement>(null);
  const provRef = useRef<HTMLSelectElement>(null);
  const cerrarRef = useRef(onCerrar);

  // Escape cierra y el foco arranca en la primera opción (teclado y lector de pantalla).
  // El ref evita reenfocar cada vez que se elige un tipo o proveedor (robaría el foco del selector).
  useEffect(() => { cerrarRef.current = onCerrar; }, [onCerrar]);
  useEffect(() => {
    primerBoton.current?.focus();
    const alTeclear = (e: KeyboardEvent) => { if (e.key === "Escape") cerrarRef.current(); };
    window.addEventListener("keydown", alTeclear);
    return () => window.removeEventListener("keydown", alTeclear);
  }, []);

  function ir(origen: "camara" | "archivo" | "drive") {
    const q = new URLSearchParams({ origen, tipo });
    if (prov) q.set("proveedor", prov);
    router.push(`/panel/cargadedocumentos?${q.toString()}`);
  }

  // Primero el origen; si falta el proveedor no se navega, se señala el selector.
  function elegir(origen: "camara" | "archivo" | "drive") {
    if (!prov) {
      setAvisoProv(true);
      provRef.current?.focus();
      return;
    }
    ir(origen);
  }

  const faltaProv = !prov;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-3 sm:items-center sm:p-6"
      onClick={onCerrar}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="titulo-elegir-carga"
        className="max-h-[92dvh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-line bg-panel p-5 shadow-[0_18px_40px_-22px_rgba(0,0,0,0.45)] sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-muted">Cargar documento</p>
            <h2 id="titulo-elegir-carga" className="mt-1 text-xl font-bold sm:text-2xl">¿Qué vas a cargar?</h2>
          </div>
          <button
            type="button"
            onClick={onCerrar}
            aria-label="Cerrar"
            className="grid size-10 shrink-0 place-items-center rounded-xl border border-line bg-panel hover:bg-hover touch-manipulation"
          >
            <X size={18} />
          </button>
        </div>

        {/* Tipo: dos baldosas chicas. La elegida queda en negro, como el mostrador. */}
        <div className="mt-5 grid grid-cols-2 gap-2">
          <button
            type="button"
            aria-pressed={tipo === "comprobante"}
            onClick={() => setTipo("comprobante")}
            className={`${TIPO} ${tipo === "comprobante" ? "border-neutral-900 bg-neutral-900 text-white dark:border-neutral-100 dark:bg-neutral-100 dark:text-neutral-900" : "border-line bg-panel hover:bg-hover"}`}
          >
            Comprobante
            <span className={`mt-0.5 text-xs font-normal ${tipo === "comprobante" ? "opacity-80" : "text-muted"}`}>Va a Ingresos</span>
          </button>
          <button
            type="button"
            aria-pressed={tipo === "lista"}
            onClick={() => setTipo("lista")}
            className={`${TIPO} ${tipo === "lista" ? "border-neutral-900 bg-neutral-900 text-white dark:border-neutral-100 dark:bg-neutral-100 dark:text-neutral-900" : "border-line bg-panel hover:bg-hover"}`}
          >
            Lista de precios
            <span className={`mt-0.5 text-xs font-normal ${tipo === "lista" ? "opacity-80" : "text-muted"}`}>Va a Listas</span>
          </button>
        </div>

        {/* De dónde sale el documento: cámara, archivo o Drive. Con lista no hay Drive (la lista se carga desde el archivo). */}
        <div className={`mt-5 grid gap-3 ${tipo === "comprobante" ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}>
          <button ref={primerBoton} type="button" onClick={() => elegir("camara")} className={OPCION}>
            <span className="grid size-12 place-items-center rounded-2xl bg-neutral-200 text-neutral-800 dark:bg-neutral-800 dark:text-neutral-100">
              <Camera size={24} />
            </span>
            <span>
              <span className="block text-lg font-bold">Abrir cámara</span>
              <span className="mt-0.5 block text-sm text-muted">Sacar la foto ahora</span>
            </span>
          </button>
          <button type="button" onClick={() => elegir("archivo")} className={OPCION}>
            <span className="grid size-12 place-items-center rounded-2xl bg-neutral-200 text-neutral-800 dark:bg-neutral-800 dark:text-neutral-100">
              <FolderOpen size={24} />
            </span>
            <span>
              <span className="block text-lg font-bold">Buscar archivo</span>
              <span className="mt-0.5 block text-sm text-muted">PDF o foto guardada</span>
            </span>
          </button>
          {tipo === "comprobante" && (
            <button type="button" onClick={() => elegir("drive")} className={OPCION}>
              <span className="grid size-12 place-items-center rounded-2xl bg-neutral-200 text-neutral-800 dark:bg-neutral-800 dark:text-neutral-100">
                <HardDrive size={24} />
              </span>
              <span>
                <span className="block text-lg font-bold">Buscar en Drive</span>
                <span className="mt-0.5 block text-sm text-muted">Ya está subido</span>
              </span>
            </button>
          )}
        </div>

        {/* Proveedor: se elige después del origen; sin él no se puede avanzar. */}
        <label className="mt-4 block text-sm font-medium">
          Proveedor
          <select
            ref={provRef}
            value={prov}
            onChange={(e) => { setProv(e.target.value); setAvisoProv(false); }}
            className={`mt-1 w-full rounded-2xl border bg-panel px-3 py-3 text-base ${faltaProv && avisoProv ? "border-neutral-900 dark:border-neutral-100" : "border-line"}`}
          >
            <option value="">Elegí el proveedor</option>
            {proveedores.map((p) => <option key={p.id_proveedor} value={p.id_proveedor}>{p.razon_social}</option>)}
          </select>
        </label>
        {faltaProv && (
          <p className={`mt-1 text-xs ${avisoProv ? "font-semibold text-fg" : "text-muted"}`}>
            Elegí el proveedor para seguir.
          </p>
        )}

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-muted">
            {tipo === "comprobante"
              ? "Se crea un borrador y lo terminás de completar."
              : "Se lee la lista, se simula y no se escribe nada hasta Aplicar."}
          </p>
          <button type="button" onClick={onCerrar} className="rounded-xl border border-line px-4 py-2 text-sm font-semibold hover:bg-hover touch-manipulation">
            Cancelar
          </button>
        </div>
      </div>
    </div>
  );
}
