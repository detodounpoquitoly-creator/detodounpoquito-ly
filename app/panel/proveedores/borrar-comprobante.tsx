"use client";
// Botón "Borrar" de un comprobante, con confirmación en dos pasos. Borra también su movimiento de cuenta corriente.
import { useState } from "react";
import { btn } from "./ui";

export default function BorrarComprobante({ id, onListo }: { id: number; onListo: () => void }) {
  const [confirmar, setConfirmar] = useState(false);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function borrar() {
    setCargando(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/comprobantes/${id}`, { method: "DELETE" });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error ?? `Error ${res.status}`);
      onListo();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo borrar");
      setConfirmar(false);
    } finally {
      setCargando(false);
    }
  }

  if (!confirmar) {
    return (
      <span className="inline-flex flex-col items-end gap-1">
        <button onClick={() => setConfirmar(true)} className={btn + " text-xs text-red-600"}>Borrar</button>
        {error && <span className="max-w-[16rem] text-right text-xs text-red-600">{error}</span>}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-xs">
      <span className="text-muted">¿Borrar?</span>
      <button onClick={borrar} disabled={cargando} className="rounded-md bg-red-600 px-2 py-1 font-medium text-white hover:bg-red-700 disabled:opacity-50">
        {cargando ? "…" : "Sí"}
      </button>
      <button onClick={() => setConfirmar(false)} disabled={cargando} className={btn + " text-xs"}>No</button>
    </span>
  );
}
