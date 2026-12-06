"use client";
import { useRef, useState } from "react";
import { Mic, Square } from "lucide-react";

// Dictado: un toque empieza a grabar, otro toque termina; el audio se transcribe y el texto vuelve por onTexto.
export default function Dictado({ onTexto, onError }: { onTexto: (t: string) => void; onError: (m: string) => void }) {
  const [grabando, setGrabando] = useState(false);
  const [procesando, setProcesando] = useState(false);
  const recorder = useRef<MediaRecorder | null>(null);
  const trozos = useRef<Blob[]>([]);

  async function enviar(blob: Blob) {
    if (blob.size === 0) return;
    setProcesando(true);
    const fd = new FormData();
    fd.append("audio", blob, "dictado.webm");
    try {
      const r = await fetch("/api/asistente/transcribir", { method: "POST", body: fd });
      const j = await r.json();
      if (!r.ok) onError(j.error ?? "No se pudo transcribir.");
      else if (!j.texto) onError("No se escuchó nada. Probá de nuevo.");
      else onTexto(j.texto as string);
    } catch {
      onError("Sin conexión con el servidor.");
    } finally {
      setProcesando(false);
    }
  }

  async function alternar() {
    if (grabando) {
      recorder.current?.stop();
      setGrabando(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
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
      onError("No hay permiso para usar el micrófono, o el navegador no lo soporta.");
    }
  }

  return (
    <button
      type="button"
      onClick={alternar}
      disabled={procesando}
      className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-semibold disabled:opacity-50 ${grabando ? "border-neutral-500 bg-neutral-500/20 text-neutral-500" : "border-line hover:bg-hover"}`}
    >
      {grabando ? <Square size={16} /> : <Mic size={16} />}
      {grabando ? "Parar y transcribir" : procesando ? "Transcribiendo…" : "Dictar"}
    </button>
  );
}
