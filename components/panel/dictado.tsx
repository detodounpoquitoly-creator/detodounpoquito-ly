"use client";

import { useEffect, useRef, useState } from "react";
import { Mic, Square } from "lucide-react";

// Dictado por voz: graba mientras está activo, transcribe con Groq (Whisper) y devuelve el texto.
export default function Dictado({
  onTexto,
  etiqueta = "Dictar",
}: {
  onTexto: (texto: string) => void;
  etiqueta?: string;
}) {
  const [grabando, setGrabando] = useState(false);
  const [procesando, setProcesando] = useState(false);
  const [error, setError] = useState("");
  const rec = useRef<MediaRecorder | null>(null);
  const trozos = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    return () => {
      if (rec.current && rec.current.state !== "inactive") rec.current.stop();
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  async function transcribir(blob: Blob) {
    setProcesando(true);
    try {
      const fd = new FormData();
      fd.append("audio", blob, "dictado.webm");
      const res = await fetch("/api/asistente/transcribir", { method: "POST", body: fd });
      const j = (await res.json().catch(() => ({}))) as { texto?: string; error?: string };
      if (!res.ok || !j.texto) throw new Error(j.error || "No se pudo transcribir el audio.");
      onTexto(j.texto);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo transcribir el audio.");
    } finally {
      setProcesando(false);
    }
  }

  async function empezar() {
    setError("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const r = new MediaRecorder(stream);
      trozos.current = [];
      r.ondataavailable = (ev) => {
        if (ev.data.size) trozos.current.push(ev.data);
      };
      r.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
        void transcribir(new Blob(trozos.current, { type: r.mimeType || "audio/webm" }));
      };
      rec.current = r;
      r.start();
      setGrabando(true);
    } catch {
      setError("No hay permiso para usar el micrófono.");
    }
  }

  function detener() {
    const r = rec.current;
    rec.current = null;
    if (r && r.state !== "inactive") r.stop();
    setGrabando(false);
  }

  return (
    <div className="space-y-1">
      <button
        type="button"
        onClick={() => (grabando ? detener() : void empezar())}
        disabled={procesando}
        className={`flex h-12 items-center justify-center gap-2 rounded-xl border border-line px-4 text-sm font-semibold disabled:opacity-40 ${
          grabando ? "bg-fg text-panel" : "bg-panel hover:bg-hover"
        }`}
      >
        {grabando ? <Square size={16} /> : <Mic size={18} />}
        {grabando ? "Detener" : procesando ? "Transcribiendo…" : etiqueta}
      </button>
      {error && <p className="text-xs font-semibold">{error}</p>}
    </div>
  );
}
