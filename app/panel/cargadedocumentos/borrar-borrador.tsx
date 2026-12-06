"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function BorrarBorrador({ id, numero }: { id: number; numero: string }) {
  const router = useRouter();
  const [msg, setMsg] = useState("");

  async function borrar() {
    if (!window.confirm(`¿Borrar el borrador ${numero}? Se borra el comprobante y la imagen. El archivo original en Drive NO se toca.`)) return;
    const r = await fetch(`/api/admin/comprobantes/${id}/borrar-borrador`, { method: "POST" });
    const j = await r.json().catch(() => ({}));
    if (r.ok) { setMsg("Borrado."); router.refresh(); }
    else setMsg(j.error ?? "No se pudo borrar");
  }

  return (
    <span className="flex items-center gap-2">
      <button onClick={borrar} className="rounded-lg border border-line px-3 py-1.5 font-medium text-muted hover:bg-hover" title="Borrar borrador e imagen (no el original de Drive)">Borrar</button>
      {msg && <span className="text-xs text-muted">{msg}</span>}
    </span>
  );
}
