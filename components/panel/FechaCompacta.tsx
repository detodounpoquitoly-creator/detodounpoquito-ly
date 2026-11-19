"use client";

import { useRef } from "react";

// Fecha compacta: muestra una fecha corta (o —) con ícono de calendario.
// Al tocar el botón se abre el calendario nativo; al elegir, llama a onGuardar.
export default function FechaCompacta({ valor, onGuardar, disabled = false }: {
  valor: string | null | undefined;
  onGuardar?: (iso: string) => void;
  disabled?: boolean;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const corta = valor ? new Date(String(valor) + "T12:00").toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit", year: "2-digit" }) : "—";

  function abrir() {
    if (disabled) return;
    const el = ref.current;
    if (!el) return;
    try { (el as HTMLInputElement & { showPicker?: () => void }).showPicker?.(); }
    catch { /* algunos navegadores no soportan showPicker */ }
    el.focus();
    el.click();
  }

  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap">
      <button type="button" onClick={abrir} disabled={disabled}
        title={disabled ? String(valor ?? "Sin vencimiento") : (valor ? "Ver/cambiar el vencimiento" : "Cargar vencimiento")}
        aria-label={valor ? "Ver calendario del vencimiento" : "Cargar vencimiento"}
        className={`rounded border border-line px-1.5 py-0.5 text-xs tabular-nums hover:bg-hover disabled:opacity-60 ${valor ? "" : "text-muted"}`}>
        {valor ? corta : <span aria-hidden>📅</span>}
      </button>
      <input ref={ref} type="date" className="sr-only" tabIndex={-1}
        value={valor ? String(valor).slice(0, 10) : ""}
        onChange={(e) => onGuardar?.(e.target.value)} />
    </span>
  );
}
