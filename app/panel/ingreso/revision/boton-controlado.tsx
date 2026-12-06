"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

// Saca el archivo de "Archivos sin comprobante" (lo marca procesado). No toca Drive.
export default function BotonControlado({ id }: { id: string }) {
  const router = useRouter();
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function marcar() {
    setOcupado(true);
    setError(null);
    const r = await fetch("/api/admin/drive/archivos/controlado", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id_archivo_drive: id }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      setError(j.error ?? "Error");
      setOcupado(false);
      return;
    }
    router.refresh();
  }

  return (
    <>
      <button type="button" onClick={marcar} disabled={ocupado}
        className="rounded border border-line px-2 py-0.5 text-xs hover:bg-black/5 disabled:opacity-50">
        {ocupado ? "…" : "Controlado"}
      </button>
      {error && <span className="text-xs text-neutral-600">{error}</span>}
    </>
  );
}
