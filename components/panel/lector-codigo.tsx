"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, X } from "lucide-react";

const FORMATOS = ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "code_39", "qr_code"];

// Lector de códigos reutilizable: cámara (BarcodeDetector) o entrada manual.
// No busca nada: devuelve el código leído a quien lo use.
export default function LectorCodigo({
  onLeer,
  soloCamara = false,
  abrirInicial = false,
  placeholder = "Código de barras o interno",
}: {
  onLeer: (codigo: string) => void;
  soloCamara?: boolean;
  // Arranca con la cámara abierta (para usarlo dentro de un cartel donde ya se eligió escanear).
  abrirInicial?: boolean;
  placeholder?: string;
}) {
  const [abierto, setAbierto] = useState(abrirInicial);
  const [codigo, setCodigo] = useState("");
  const [error, setError] = useState("");
  const videoRef = useRef<HTMLVideoElement>(null);
  const onLeerRef = useRef(onLeer);
  const [soportaCamara] = useState(() => typeof window !== "undefined" && "BarcodeDetector" in window);

  useEffect(() => {
    onLeerRef.current = onLeer;
  }, [onLeer]);

  useEffect(() => {
    if (!abierto) return;
    let activo = true;
    let timer: number | undefined;
    let stream: MediaStream | null = null;
    const Detector = (
      window as unknown as {
        BarcodeDetector?: new (o: { formats: string[] }) => {
          detect: (v: HTMLVideoElement) => Promise<{ rawValue: string }[]>;
        };
      }
    ).BarcodeDetector;

    (async () => {
      if (!Detector) return;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } } });
        if (!activo) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        const det = new Detector({ formats: FORMATOS });
        timer = window.setInterval(async () => {
          if (!videoRef.current) return;
          try {
            const r = await det.detect(videoRef.current);
            if (r.length) {
              const leido = r[0].rawValue;
              setCodigo(leido);
              setAbierto(false);
              onLeerRef.current(leido);
            }
          } catch {
            /* frame sin datos: seguimos */
          }
        }, 400);
      } catch {
        setError("No se pudo abrir la cámara. Escribí el código.");
      }
    })();

    return () => {
      activo = false;
      if (timer) window.clearInterval(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [abierto]);

  function buscar() {
    const c = codigo.trim();
    if (!c) return;
    setError("");
    onLeer(c);
  }

  return (
    <div className="space-y-2">
      {soloCamara ? (
        <button
          type="button"
          onClick={() => { setError(""); setAbierto((v) => !v); }}
          disabled={!soportaCamara}
          aria-label="Escanear con la cámara"
          className="grid size-12 shrink-0 place-items-center rounded-xl border border-line bg-panel hover:bg-hover disabled:opacity-40"
        >
          <Camera size={20} />
        </button>
      ) : (
        <div className="flex gap-2">
          <input
            value={codigo}
            onChange={(e) => setCodigo(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                buscar();
              }
            }}
            placeholder={placeholder}
            autoComplete="off"
            enterKeyHint="search"
            className="min-w-0 flex-1 rounded-xl border border-line bg-panel px-4 py-3 text-base"
          />
          <button
            type="button"
            onClick={buscar}
            disabled={!codigo.trim()}
            className="rounded-xl border border-line bg-panel px-4 py-3 text-sm font-semibold hover:bg-hover disabled:opacity-40"
          >
            Buscar
          </button>
          <button
            type="button"
            onClick={() => { setError(""); setAbierto((v) => !v); }}
            disabled={!soportaCamara}
            aria-label="Escanear con la cámara"
            className="grid size-12 shrink-0 place-items-center rounded-xl border border-line bg-panel hover:bg-hover disabled:opacity-40"
          >
            <Camera size={20} />
          </button>
        </div>
      )}

      {abierto && (
        <div className="relative overflow-hidden rounded-xl border border-line bg-black">
          <video ref={videoRef} muted playsInline className="aspect-video w-full object-cover" />
          <button
            type="button"
            onClick={() => setAbierto(false)}
            className="absolute right-2 top-2 rounded-full bg-black/60 p-1 text-white"
            aria-label="Cerrar cámara"
          >
            <X size={18} />
          </button>
        </div>
      )}

      {!soportaCamara && (
        <p className="text-xs text-muted">Este navegador no lee códigos con la cámara: escribí el código.</p>
      )}
      {error && <p className="text-sm font-semibold">{error}</p>}
    </div>
  );
}
