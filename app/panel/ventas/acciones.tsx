"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/client";
export default function Acciones({ id, estado }: { id:number; estado:string }) {
  const router = useRouter(); const [err, setErr] = useState(""); const [env, setEnv] = useState(false);
  async function ir(nuevo:string) {
    let motivo: string | null = null;
    if (nuevo === "ANULADA") { motivo = window.prompt("Motivo de la anulación (el stock vuelve a quedar disponible):"); if (motivo === null) return; }
    setEnv(true); setErr("");
    const { error } = await supabaseBrowser().rpc("cambiar_estado_pedido", { p_id_venta: id, p_estado: nuevo, p_motivo: motivo });
    setEnv(false);
    if (error) return setErr(error.message);
    router.refresh();
  }
  if (estado === "ENTREGADA" || estado === "ANULADA") return null;
  const b = "rounded-md border border-line px-3 py-1.5 text-sm hover:bg-hover disabled:opacity-50";
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2">
      {estado === "PENDIENTE" && <button disabled={env} className={b} onClick={() => ir("PAGADA")}>Marcar pagado</button>}
      <button disabled={env} className={b} onClick={() => ir("ENTREGADA")}>Marcar entregado</button>
      <button disabled={env} className={`${b} text-accent`} onClick={() => ir("ANULADA")}>Anular</button>
      {err && <span className="text-sm text-accent">{err}</span>}
    </div>
  );
}
