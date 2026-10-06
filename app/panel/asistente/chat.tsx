"use client";
import { useState } from "react";

type Msg = { rol: "user" | "model"; texto: string };

// Chat con el asistente (solo administrador). Solo envía al tocar el botón: sin llamadas automáticas.
export default function Chat() {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [txt, setTxt] = useState("");
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState("");

  async function enviar() {
    const t = txt.trim();
    if (!t || cargando) return;
    const nuevos: Msg[] = [...msgs, { rol: "user", texto: t }];
    setMsgs(nuevos); setTxt(""); setError(""); setCargando(true);
    try {
      const r = await fetch("/api/asistente", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mensajes: nuevos }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) setError(j.error ?? "No se pudo obtener la respuesta.");
      else setMsgs([...nuevos, { rol: "model", texto: j.texto }]);
    } catch {
      setError("No se pudo conectar. Probá de nuevo.");
    }
    setCargando(false);
  }

  return (
    <div className="space-y-3 rounded-lg border border-line p-4">
      <h2 className="font-semibold">Preguntarle al asistente</h2>
      {msgs.length > 0 && (
        <ul className="space-y-2 text-sm">
          {msgs.map((m, i) => (
            <li key={i} className={m.rol === "user" ? "text-muted" : ""}><b>{m.rol === "user" ? "Vos: " : "Asistente: "}</b><span className="whitespace-pre-wrap">{m.texto}</span></li>
          ))}
        </ul>
      )}
      {error && <p className="text-sm text-red-500">{error}</p>}
      <div className="flex gap-2">
        <input value={txt} maxLength={1000} onChange={(e) => setTxt(e.target.value)} onKeyDown={(e) => e.key === "Enter" && enviar()} placeholder="Ej: ¿qué debería atender primero hoy?" className="w-full rounded-md border border-line bg-panel px-3 py-2 text-sm outline-none focus:border-accent" />
        <button onClick={enviar} disabled={cargando || !txt.trim()} className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-fg disabled:opacity-50">{cargando ? "…" : "Preguntar"}</button>
      </div>
    </div>
  );
}
