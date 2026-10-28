"use client";
import { useEffect, useState } from "react";
import { Bell, BellOff } from "lucide-react";

type Estado = "cargando" | "no-soportado" | "apagado" | "activo" | "bloqueado";

// Convierte la clave pública VAPID (base64url) al formato que pide el navegador.
function claveServidor(b64: string) {
  const base = (b64 + "=".repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(base), (c) => c.charCodeAt(0));
}

// `texto`: lo que dice el botón (en Mis mascotas se usa para los recordatorios).
export default function AvisosOfertas({ texto = "Avisarme de ofertas" }: { texto?: string } = {}) {
  const [estado, setEstado] = useState<Estado>("cargando");
  const [msg, setMsg] = useState("");

  useEffect(() => {
    let vivo = true;
    (async () => {
      if (!("serviceWorker" in navigator) || !("PushManager" in window)) return vivo && setEstado("no-soportado");
      const reg = await navigator.serviceWorker.getRegistration("/");
      const sub = await reg?.pushManager.getSubscription();
      if (vivo) setEstado(sub ? "activo" : "apagado");
      // Si ya estaba suscripto, se reenvía: así queda asociado al cliente cuando inicia sesión (avisos de reposición).
      if (sub) fetch("/api/push/suscribir", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(sub) }).catch(() => {});
    })();
    return () => { vivo = false; };
  }, []);

  async function activar() {
    setMsg("");
    const permiso = await Notification.requestPermission();
    if (permiso !== "granted") return setEstado("bloqueado");
    const reg = await navigator.serviceWorker.register("/sw.js");
    await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: claveServidor(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!) as unknown as BufferSource,
    });
    const r = await fetch("/api/push/suscribir", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(sub) });
    if (!r.ok) return setMsg("No se pudo guardar el aviso. Probá de nuevo.");
    setEstado("activo");
  }

  if (estado === "no-soportado") return null;
  // En el celular solo el ícono (el texto queda para lectores de pantalla), así el encabezado entra en el ancho.
  if (estado === "activo") return <span className="flex items-center gap-1 text-xs text-muted" title="Avisos activados"><Bell size={14} /><span className="sr-only sm:not-sr-only">Avisos activados</span></span>;
  if (estado === "bloqueado") return <span className="flex items-center gap-1 text-xs text-muted" title="Avisos bloqueados en el navegador"><BellOff size={14} /><span className="sr-only sm:not-sr-only">Avisos bloqueados en el navegador</span></span>;
  return (
    <button onClick={activar} disabled={estado === "cargando"} title={texto}
      className="flex items-center gap-1 rounded-lg border border-line px-2.5 py-2 text-sm hover:bg-hover sm:px-3">
      <BellOff size={16} /><span className="sr-only sm:not-sr-only">{texto}</span>{msg && <span className="ml-1 text-xs text-muted">{msg}</span>}
    </button>
  );
}
