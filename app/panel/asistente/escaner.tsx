"use client";
import { useEffect, useRef, useState } from "react";

import { Camera, X } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { tablaAsistente } from "@/lib/asistente";

type Producto = { id_producto: number; nombre: string; codigo_interno: string; codigo_ean: string | null; stock_actual: number; estado: string };
type Resultado = { codigo: string; producto: Producto | null; precio: number | null };

const FORMATOS = ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "code_39", "qr_code"];
const money = (n: number) => n.toLocaleString("es-AR", { style: "currency", currency: "ARS" });
// El código se usa dentro de un filtro .or(): solo caracteres seguros.
const codigoValido = (c: string) => /^[A-Za-z0-9._-]{1,50}$/.test(c);

// Escáner de solo lectura: lee el código con la cámara (BarcodeDetector) o se escribe a mano, y muestra precio y stock.
export default function Escaner() {
  const [abierto, setAbierto] = useState(false);
  const [codigo, setCodigo] = useState("");
  const [buscando, setBuscando] = useState(false);
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const [error, setError] = useState("");
  const videoRef = useRef<HTMLVideoElement>(null);
  // Se calcula al montar en el cliente: sin BarcodeDetector la cámara no sirve y queda el campo a mano.
  const [soportaCamara] = useState(() => typeof window !== "undefined" && "BarcodeDetector" in window);

  async function buscar(raw: string) {
    const c = raw.trim();
    setError("");
    setResultado(null);
    if (!codigoValido(c)) {
      setError("El código tiene caracteres no válidos.");
      return;
    }
    setBuscando(true);
    const sb = supabaseBrowser();
    const { data, error: errBusq } = await sb
      .from("productos")
      .select("id_producto,nombre,codigo_interno,codigo_ean,stock_actual,estado")
      .or(`codigo_ean.eq.${c},codigo_interno.eq.${c}`)
      .limit(1);
    if (errBusq) {
      setError("No se pudo buscar el producto.");
      setBuscando(false);
      return;
    }
    const producto = (data?.[0] as Producto | undefined) ?? null;
    let precio: number | null = null;
    if (producto) {
      // panel_productos: el vendedor sin permiso de costos no lee la tabla precios.
      const { data: pr } = await sb.from("panel_productos").select("precio_publico").eq("id_producto", producto.id_producto).maybeSingle();
      precio = pr ? Number(pr.precio_publico) : null;
    }
    setResultado({ codigo: c, producto, precio });
    setBuscando(false);
    // Registro de escaneos (best effort: si la tabla no existe, la búsqueda igual funciona)
    await tablaAsistente(sb, "asistente_registro").insert({
      tipo: "escaneo",
      entrada: c,
      resultado: producto ? "encontrado" : "sin_coincidencia",
      id_producto: producto?.id_producto ?? null,
    });
  }

  // Cámara: solo mientras el panel de escaneo está abierto.
  useEffect(() => {
    if (!abierto) return;
    let activo = true;
    let timer: number | undefined;
    let stream: MediaStream | null = null;
    const Detector = (window as unknown as { BarcodeDetector?: new (o: { formats: string[] }) => { detect: (v: HTMLVideoElement) => Promise<{ rawValue: string }[]> } }).BarcodeDetector;

    (async () => {
      if (!Detector) return;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } } });
        if (!activo) { stream.getTracks().forEach((t) => t.stop()); return; }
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
              void buscar(leido);
            }
          } catch { /* frame sin datos: seguimos */ }
        }, 400);
      } catch {
        setError("No se pudo abrir la cámara. Escribí el código abajo.");
      }
    })();

    return () => {
      activo = false;
      if (timer) window.clearInterval(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [abierto]);

  return (
    <div className="space-y-3 rounded-lg border border-line bg-panel p-4">
      <p className="text-sm font-semibold text-muted">Escanear producto</p>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setAbierto((v) => !v)}
          disabled={!soportaCamara}
          className="flex items-center gap-2 rounded-lg border border-line px-3 py-2 text-sm font-semibold hover:bg-hover disabled:opacity-50"
          aria-label="Abrir cámara para escanear"
        >
          <Camera size={18} /> {abierto ? "Cerrar cámara" : "Abrir cámara"}
        </button>
        <form
          className="flex gap-2"
          onSubmit={(e) => { e.preventDefault(); void buscar(codigo); }}
        >
          <input
            value={codigo}
            onChange={(e) => setCodigo(e.target.value)}
            placeholder="Código de barras o interno"
            className="w-56 rounded-lg border border-line bg-panel px-3 py-2 text-sm"
          />
          <button type="submit" disabled={buscando || !codigo.trim()} className="rounded-lg border border-line px-3 py-2 text-sm font-semibold hover:bg-hover disabled:opacity-50">
            Buscar
          </button>
        </form>
      </div>

      {abierto && (
        <div className="relative overflow-hidden rounded-lg border border-line bg-black">
          <video ref={videoRef} muted playsInline className="aspect-video w-full object-cover" />
          <button type="button" onClick={() => setAbierto(false)} className="absolute right-2 top-2 rounded-full bg-black/60 p-1 text-white" aria-label="Cerrar cámara">
            <X size={18} />
          </button>
        </div>
      )}

      {!soportaCamara && <p className="text-sm text-muted">Este navegador no lee códigos con la cámara: escribí el código.</p>}
      {buscando && <p className="text-sm text-muted">Buscando…</p>}
      {error && <p className="text-sm text-neutral-500">{error}</p>}
      {resultado && (
        <div className="rounded-md border border-line p-3 text-sm">
          {resultado.producto ? (
            <>
              <p className="font-semibold">{resultado.producto.nombre}</p>
              <p className="text-muted">Cód. {resultado.producto.codigo_interno}{resultado.producto.codigo_ean ? ` · EAN ${resultado.producto.codigo_ean}` : ""}</p>
              <p className="mt-1">Precio: <b>{resultado.precio != null ? money(resultado.precio) : "sin precio"}</b> · Stock: <b>{Number(resultado.producto.stock_actual)}</b>{resultado.producto.estado !== "ACTIVO" ? " · producto inactivo" : ""}</p>
            </>
          ) : (
            <p>No hay ningún producto con el código <b>{resultado.codigo}</b>.</p>
          )}
        </div>
      )}
    </div>
  );
}
