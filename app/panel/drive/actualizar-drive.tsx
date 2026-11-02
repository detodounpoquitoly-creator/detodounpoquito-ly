"use client";
import { useState } from "react";

// Dispara la misma automatización que "Escanear Drive" en Revisión (/api/admin/ciclo/fire).
export default function ActualizarDrive() {
  const [cargando, setCargando] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function actualizar() {
    setCargando(true);
    setMsg(null);
    try {
      const res = await fetch("/api/admin/ciclo/fire", { method: "POST" });
      const data = await res.json();
      setMsg(res.ok ? "✓ " + (data.mensaje ?? "Ciclo iniciado.") : "⚠ " + (data.error ?? "Error desconocido"));
    } catch {
      setMsg("⚠ No se pudo conectar con el servidor.");
    } finally {
      setCargando(false);
    }
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        onClick={actualizar}
        disabled={cargando}
        className="rounded-md border border-line bg-panel px-3 py-1.5 text-sm hover:bg-hover disabled:opacity-60"
      >
        {cargando ? "Actualizando…" : "⟳ Actualizar carpeta Comprobantes Recibidos"}
      </button>
      {msg && <p className="max-w-xs text-right text-xs text-muted">{msg}</p>}
    </div>
  );
}
