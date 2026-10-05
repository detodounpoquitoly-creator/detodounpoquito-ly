"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/client";
export default function Envio({ id, actual }: { id: number; actual: number }) {
  const router = useRouter(); const [v, setV] = useState(String(actual || "")); const [msg, setMsg] = useState("");
  async function guardar() {
    const monto = Number(v.replace(",", ".") || 0);
    if (!Number.isFinite(monto) || monto < 0) return setMsg("Monto inválido");
    const { error } = await supabaseBrowser().rpc("fijar_costo_envio", { p_id_venta: id, p_monto: monto });
    if (error) return setMsg(error.message);
    setMsg("Guardado"); router.refresh();
  }
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
      <label className="text-muted">Envío $</label>
      <input value={v} onChange={(e) => setV(e.target.value)} inputMode="decimal" placeholder="0" className="w-24 rounded-md border border-line bg-bg px-2 py-1 outline-none focus:border-accent" />
      <button onClick={guardar} className="rounded-md border border-line px-3 py-1 hover:bg-hover">Guardar</button>
      {msg && <span className="text-xs text-muted">{msg}</span>}
    </div>
  );
}
