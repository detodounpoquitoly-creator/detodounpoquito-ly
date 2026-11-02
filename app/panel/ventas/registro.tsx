"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/client";

// Mover un pedido al registro (sale de la lista activa) o borrarlo. Borrar solo está permitido
// para pendientes y anulados; la base vuelve a comprobarlo (función borrar_pedido).
export default function Registro({ id, estado, enRegistro }: { id: number; estado: string; enRegistro: boolean }) {
  const router = useRouter();
  const [env, setEnv] = useState(false);
  const [err, setErr] = useState("");
  const puedeBorrar = estado === "PENDIENTE" || estado === "ANULADA";
  const b = "rounded-md border border-line px-3 py-1.5 text-sm hover:bg-hover disabled:opacity-50";

  async function mover() {
    setEnv(true); setErr("");
    const { error } = await supabaseBrowser().rpc("archivar_pedido", { p_id_venta: id, p_en_registro: !enRegistro });
    setEnv(false);
    if (error) return setErr(error.message);
    router.refresh();
  }

  async function borrar() {
    const stock = estado === "PENDIENTE" ? " Se devuelve el stock de sus productos." : "";
    if (!window.confirm(`¿Borrar el pedido #${id} definitivamente?${stock} No se puede deshacer.`)) return;
    setEnv(true); setErr("");
    const { error } = await supabaseBrowser().rpc("borrar_pedido", { p_id_venta: id });
    setEnv(false);
    if (error) return setErr(error.message);
    router.refresh();
  }

  return (
    <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3">
      <button disabled={env} className={b} onClick={mover}>{enRegistro ? "Sacar del registro" : "Mover a registro"}</button>
      <button disabled={env || !puedeBorrar} title={puedeBorrar ? "Borrar el pedido" : "Solo se borran pedidos pendientes o anulados"}
        className={`${b} text-accent`} onClick={borrar}>Borrar</button>
      {err && <span className="text-sm text-accent">{err}</span>}
    </div>
  );
}
