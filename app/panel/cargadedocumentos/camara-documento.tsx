"use client";

// Cámara para el comprobante: pensada en vertical, con recuadro guía de esquinas. La foto se recorta
// al recuadro y solo se guarda la parte recortada. Sin cámara o sin permiso, se ofrece el explorador de archivos.
import { useEffect, useRef, useState } from "react";
import { Check, FolderOpen, RefreshCcw, RotateCw, X } from "lucide-react";

type Props = {
  onUsar: (archivo: File) => void;
  onCerrar: () => void;
  onSinCamara: () => void;
};

type Estado = "iniciando" | "vivo" | "revision" | "sin-camara";
type Foto = { blob: Blob; url: string };

const CALIDAD = 0.92;
const ESQUINA = "absolute size-10 border-white";
const ESQUINAS = [
  "left-0 top-0 rounded-tl-xl border-l-4 border-t-4",
  "right-0 top-0 rounded-tr-xl border-r-4 border-t-4",
  "bottom-0 left-0 rounded-bl-xl border-b-4 border-l-4",
  "bottom-0 right-0 rounded-br-xl border-b-4 border-r-4",
];
const BOTON = "flex min-h-16 flex-col items-center justify-center gap-1 rounded-2xl border border-white/30 px-2 py-2 text-sm font-semibold hover:bg-white/10 disabled:opacity-40 touch-manipulation";
const BOTON_FUERTE = "flex min-h-16 flex-col items-center justify-center gap-1 rounded-2xl bg-white px-2 py-2 text-sm font-bold text-neutral-900 hover:bg-neutral-200 touch-manipulation";

function soportaCamara(): boolean {
  return typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia;
}

// Gira la imagen 90° a la derecha (botón «Girar» de la revisión).
async function girarBlob(blob: Blob): Promise<Blob> {
  const bmp = await createImageBitmap(blob);
  const c = document.createElement("canvas");
  c.width = bmp.height;
  c.height = bmp.width;
  const ctx = c.getContext("2d");
  if (!ctx) { bmp.close(); return blob; }
  ctx.translate(c.width, 0);
  ctx.rotate(Math.PI / 2);
  ctx.drawImage(bmp, 0, 0);
  bmp.close();
  return new Promise((res) => c.toBlob((b) => res(b ?? blob), "image/jpeg", CALIDAD));
}

export default function CamaraDocumento({ onUsar, onCerrar, onSinCamara }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const visorRef = useRef<HTMLDivElement>(null);
  const guiaRef = useRef<HTMLDivElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  // Cada arranque tiene su número: si la cámara se cierra mientras se pide permiso, el stream que llega se corta.
  const arranque = useRef(0);
  // Sin soporte de cámara (p. ej. http sin HTTPS) se pasa directo a la pantalla de «Buscar archivo».
  const [estado, setEstado] = useState<Estado>(() => (soportaCamara() ? "iniciando" : "sin-camara"));
  const [foto, setFoto] = useState<Foto | null>(null);
  const [girando, setGirando] = useState(false);

  function detener() {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }

  async function iniciar() {
    const esteArranque = ++arranque.current;
    detener();
    if (!soportaCamara()) return;
    try {
      const s = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 2560 } },
      });
      if (esteArranque !== arranque.current) { s.getTracks().forEach((t) => t.stop()); return; }
      streamRef.current = s;
      const v = videoRef.current;
      if (v) { v.srcObject = s; await v.play().catch(() => undefined); }
      setEstado("vivo");
    } catch {
      if (esteArranque === arranque.current) setEstado("sin-camara");
    }
  }

  useEffect(() => {
    // Abrir el dispositivo de cámara es sincronizar con un sistema externo: caso válido de efecto.
    // Arranca una sola vez: el componente se monta al abrir la cámara y se desmonta al cerrarla.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void iniciar();
    return () => { arranque.current++; detener(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const alTeclear = (e: KeyboardEvent) => { if (e.key === "Escape") onCerrar(); };
    window.addEventListener("keydown", alTeclear);
    return () => window.removeEventListener("keydown", alTeclear);
  }, [onCerrar]);

  // Libera la URL de la foto cuando cambia o al cerrar.
  useEffect(() => () => { if (foto) URL.revokeObjectURL(foto.url); }, [foto]);

  function sacar() {
    const v = videoRef.current, visor = visorRef.current, guia = guiaRef.current;
    if (!v || !visor || !guia || !v.videoWidth) return;
    // Recorta lo que se ve dentro del recuadro guía (el video se muestra en modo «cubrir»).
    const vis = visor.getBoundingClientRect();
    const gia = guia.getBoundingClientRect();
    const escala = Math.max(vis.width / v.videoWidth, vis.height / v.videoHeight);
    const ox = (vis.width - v.videoWidth * escala) / 2;
    const oy = (vis.height - v.videoHeight * escala) / 2;
    const c = document.createElement("canvas");
    c.width = Math.round(gia.width / escala);
    c.height = Math.round(gia.height / escala);
    const ctx = c.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(
      v,
      (gia.left - vis.left - ox) / escala,
      (gia.top - vis.top - oy) / escala,
      gia.width / escala,
      gia.height / escala,
      0, 0, c.width, c.height,
    );
    c.toBlob((b) => {
      if (!b) return;
      detener();
      setFoto({ blob: b, url: URL.createObjectURL(b) });
      setEstado("revision");
    }, "image/jpeg", CALIDAD);
  }

  async function girar() {
    if (!foto || girando) return;
    setGirando(true);
    const nuevo = await girarBlob(foto.blob);
    setFoto({ blob: nuevo, url: URL.createObjectURL(nuevo) });
    setGirando(false);
  }

  function usar() {
    if (!foto) return;
    onUsar(new File([foto.blob], `comprobante-${Date.now()}.jpg`, { type: "image/jpeg" }));
  }

  function sacarOtra() {
    setFoto(null);
    setEstado("iniciando");
    void iniciar();
  }

  const enRevision = estado === "revision" && foto;

  return (
    <div role="dialog" aria-modal="true" aria-label="Cámara del comprobante" className="fixed inset-0 z-50 flex flex-col bg-neutral-950 text-white">
      <div className="flex items-center justify-between gap-3 px-4 py-3">
        <div className="min-w-0">
          <p className="text-base font-bold">{enRevision ? "¿Se lee bien?" : "Sacá la foto"}</p>
          {!enRevision && estado !== "sin-camara" && (
            <p className="text-xs text-neutral-400">Teléfono en vertical · encuadrá el comprobante dentro del recuadro</p>
          )}
        </div>
        <button type="button" onClick={onCerrar} aria-label="Cerrar cámara"
          className="grid size-11 shrink-0 place-items-center rounded-xl border border-white/30 hover:bg-white/10 touch-manipulation">
          <X size={20} />
        </button>
      </div>

      {enRevision && (
        <div className="flex min-h-0 flex-1 items-center justify-center p-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={foto.url} alt="Foto recortada del comprobante" className="max-h-full max-w-full rounded-lg bg-white object-contain" />
        </div>
      )}

      {estado === "sin-camara" && (
        <div className="flex flex-1 flex-col items-center justify-center gap-5 p-6 text-center">
          <p className="max-w-sm text-sm text-neutral-300">
            No hay cámara disponible o no diste permiso. Elegí la foto o el PDF desde el explorador de archivos.
          </p>
          <button type="button" onClick={onSinCamara}
            className="inline-flex min-h-14 items-center gap-2 rounded-2xl bg-white px-6 py-3 text-base font-bold text-neutral-900 hover:bg-neutral-200 touch-manipulation">
            <FolderOpen size={20} /> Buscar archivo
          </button>
        </div>
      )}

      {(estado === "iniciando" || estado === "vivo") && (
        <div ref={visorRef} className="relative min-h-0 flex-1 overflow-hidden bg-black">
          <video ref={videoRef} autoPlay playsInline muted className="absolute inset-0 size-full object-cover" />
          {/* Recuadro guía: formato vertical de hoja. Lo de afuera queda oscurecido. */}
          <div className="pointer-events-none absolute inset-0 grid place-items-center">
            <div ref={guiaRef} className="relative h-[70%] aspect-[3/4] shadow-[0_0_0_100vmax_rgba(0,0,0,0.55)]">
              {ESQUINAS.map((c) => <span key={c} className={`${ESQUINA} ${c}`} />)}
            </div>
          </div>
          {estado === "iniciando" && (
            <p className="absolute inset-x-0 top-1/2 text-center text-sm text-neutral-300">Abriendo la cámara…</p>
          )}
        </div>
      )}

      <div className="p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        {enRevision && (
          <div className="grid grid-cols-3 gap-2">
            <button type="button" onClick={sacarOtra} className={BOTON}><RefreshCcw size={20} />Sacar otra</button>
            <button type="button" onClick={girar} disabled={girando} className={BOTON}><RotateCw size={20} />Girar</button>
            <button type="button" onClick={usar} className={BOTON_FUERTE}><Check size={20} />Usar esta</button>
          </div>
        )}
        {estado === "vivo" && (
          <div className="flex justify-center">
            <button type="button" onClick={sacar} aria-label="Sacar foto"
              className="grid size-20 place-items-center rounded-full border-4 border-white bg-white/20 hover:bg-white/30 touch-manipulation">
              <span className="size-14 rounded-full bg-white" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
