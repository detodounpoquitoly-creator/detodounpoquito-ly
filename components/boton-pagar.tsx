"use client";
import { useState } from "react";
export default function BotonPagar({ id }: { id: number }) {
  const [cargando, setCargando] = useState(false); const [err, setErr] = useState("");
  async function pagar() {
    setCargando(true); setErr("");
    const r = await fetch("/api/mp/preferencia", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id_venta: id }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.url) { setCargando(false); return setErr(j.error ?? "No pudimos iniciar el pago."); }
    window.location.href = j.url;
  }
  return (<div className="mt-3"><button onClick={pagar} disabled={cargando} className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-fg disabled:opacity-60">{cargando ? "Abriendo Mercado Pago…" : "Pagar con Mercado Pago"}</button>{err && <p className="mt-1 text-xs text-accent">{err}</p>}</div>);
}
