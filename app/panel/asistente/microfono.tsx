"use client";
import { useRef, useState } from "react";
import { Mic } from "lucide-react";

type Respuesta = { texto: string; estado: string; mensaje: string };

// Push-to-talk: graba mientras el botón está apretado; al soltarlo transcribe y muestra el resultado.
export default function Microfono() {
  const [grabando, setGrabando] = useState(false);
  const [procesando, setProcesando] = useState(false);
  const [resp, setResp] = useState<Respuesta | null>(null);
  const [error, setError] = useState("");
  const apretado = useRef(false);
  const recorder = useRef<MediaRecorder | null>(null);
  const trozos = useRef<Blob[]>([]);

  async function empezar() {
    if (apretado.current || procesando) return;
    apretado.current = true;
    setError("");
    setResp(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      // Si el dedo ya se levantó mientras pedíamos permiso, no grabamos.
      if (!apretado.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const rec = new MediaRecorder(stream);
      trozos.current = [];
      rec.ondataavailable = (ev) => { if (ev.data.size) trozos.current.push(ev.data); };
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        void enviar(new Blob(trozos.current, { type: rec.mimeType || "audio/webm" }));
      };
      recorder.current = rec;
      rec.start();
      setGrabando(true);
    } catch {
      apretado.current = false;
      setError("No hay permiso para usar el micrófono, o el navegador no lo soporta.");
    }
  }

  function soltar() {
    apretado.current = false;
    const rec = recorder.current;
    recorder.current = null;
    if (rec && rec.state !== "inactive") rec.stop();
    setGrabando(false);
  }

  async function enviar(blob: Blob) {
    if (blob.size === 0) return;
    setProcesando(true);
    const fd = new FormData();
    fd.append("audio", blob, "comando.webm");
    try {
      const r = await fetch("/api/asistente/voz", { method: "POST", body: fd });
      const j = await r.json();
      if (!r.ok) setError(j.error ?? "No se pudo procesar el comando.");
      else {
        const base = j as Respuesta;
        // Si no es un comando aprobado, la IA interpreta lo que dijiste (solo administrador; el vendedor ve el mensaje original).
        if (base.estado !== "aprobado" && base.texto) {
          const ia = await fetch("/api/asistente", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ mensajes: [{ rol: "user", texto: base.texto }] }),
          }).then(async (x) => (x.ok ? ((await x.json()) as { texto?: string }) : null)).catch(() => null);
          if (ia?.texto) base.mensaje = ia.texto;
        }
        setResp(base);
      }
    } catch {
      setError("Sin conexión con el servidor.");
    } finally {
      setProcesando(false);
    }
  }

  const etiqueta = grabando ? "Grabando… soltá para enviar" : procesando ? "Procesando…" : "Mantené apretado para hablar";

  return (
    <div className="space-y-3 rounded-lg border border-line bg-panel p-4">
      <p className="text-sm font-semibold text-muted">Llamar al asistente</p>
      <div className="flex items-center gap-4">
        <button
          type="button"
          onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); void empezar(); }}
          onPointerUp={soltar}
          onPointerCancel={soltar}
          onContextMenu={(e) => e.preventDefault()}
          disabled={procesando}
          aria-label="Mantener para hablar con el asistente"
          className={`flex size-16 touch-none select-none items-center justify-center rounded-full border-2 transition ${grabando ? "border-neutral-500 bg-neutral-500/20 text-neutral-500" : "border-accent bg-accent/10 text-accent hover:bg-accent/20"} disabled:opacity-50`}
        >
          <Mic size={28} />
        </button>
        <p className="text-sm text-muted">{etiqueta}</p>
      </div>
      {error && <p className="text-sm text-neutral-500">{error}</p>}
      {resp && (
        <div className="rounded-md border border-line p-3 text-sm">
          <p className="italic">“{resp.texto}”</p>
          <p className="mt-1 font-medium">{resp.mensaje}</p>
        </div>
      )}
    </div>
  );
}
