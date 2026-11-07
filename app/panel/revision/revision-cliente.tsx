"use client";
import { useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";

const sb = supabaseBrowser();

type Archivo = {
  id_archivo_drive: string;
  nombre: string;
  tipo_documento: string | null;
  numero_comprobante: string | null;
  fecha_documento: string | null;
  estado: string;
  id_proveedor: number | null;
  id_comprobante: number | null;
  fecha_registro: string | null;
  confianza?: number | null;
  manuscrito?: boolean | null;
};
type Prov = { id_proveedor: number; razon_social: string; cuit: string };

const TIPO_BADGE: Record<string, string> = {
  factura: "bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200",
  remito: "bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200",
  no_valido: "bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200",
  pago: "bg-purple-100 text-purple-800 dark:bg-purple-900 dark:text-purple-200",
  recibo: "bg-teal-100 text-teal-800 dark:bg-teal-900 dark:text-teal-200",
};
const btn = "rounded-md border border-line px-3 py-1.5 text-sm hover:bg-hover disabled:opacity-50";
const input = "w-full rounded-md border border-line bg-panel px-2 py-1.5 text-sm outline-none focus:border-accent";

export default function RevisionCliente({ archivos: init, proveedores }: { archivos: Archivo[]; proveedores: Prov[] }) {
  const [archivos, setArchivos] = useState(init);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<Record<string, string>>({});
  const [editProv, setEditProv] = useState<Record<string, number>>({});
  const [nuevoCuit, setNuevoCuit] = useState<Record<string, string>>({});
  const [nuevaRazon, setNuevaRazon] = useState<Record<string, string>>({});
  const [provs, setProvs] = useState(proveedores);
  const [scanning, setScanning] = useState(false);
  const [scanMsg, setScanMsg] = useState<string | null>(null);

  function setM(id: string, t: string) { setMsg((m) => ({ ...m, [id]: t })); }

  async function escanearDrive() {
    setScanning(true);
    setScanMsg(null);
    try {
      const res = await fetch("/api/admin/ciclo/fire", { method: "POST" });
      const data = await res.json();
      if (!res.ok) setScanMsg("⚠ " + (data.error ?? "Error desconocido"));
      else setScanMsg("✓ " + (data.mensaje ?? "Ciclo iniciado."));
    } catch {
      setScanMsg("⚠ No se pudo conectar con el servidor.");
    } finally {
      setScanning(false);
    }
  }

  async function marcarProcesado(id: string) {
    setBusy(id);
    const { error } = await sb.from("archivos_procesados").update({ estado: "procesado" }).eq("id_archivo_drive", id);
    setBusy(null);
    if (error) return setM(id, error.message);
    setArchivos((a) => a.filter((x) => x.id_archivo_drive !== id));
  }

  async function asignarProveedor(archivo: Archivo) {
    const idProv = editProv[archivo.id_archivo_drive];
    if (!idProv) return setM(archivo.id_archivo_drive, "Elegí un proveedor.");
    setBusy(archivo.id_archivo_drive);
    const { error } = await sb.from("archivos_procesados")
      .update({ id_proveedor: idProv })
      .eq("id_archivo_drive", archivo.id_archivo_drive);
    setBusy(null);
    if (error) return setM(archivo.id_archivo_drive, error.message);
    setM(archivo.id_archivo_drive, "Proveedor asignado. Aún en revisión — marcá como procesado cuando estés listo.");
    setArchivos((a) => a.map((x) => x.id_archivo_drive === archivo.id_archivo_drive ? { ...x, id_proveedor: idProv } : x));
  }

  async function crearYAsignar(archivo: Archivo) {
    const id = archivo.id_archivo_drive;
    const razon = (nuevaRazon[id] ?? "").trim();
    const cuit = (nuevoCuit[id] ?? "").replace(/\D/g, "");
    if (razon.length < 2) return setM(id, "Escribí la razón social.");
    if (cuit.length !== 11) return setM(id, "CUIT debe tener 11 dígitos.");
    setBusy(id);
    const res = await fetch("/api/revision/proveedor", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id_archivo_drive: id, razon_social: razon, cuit }),
    });
    const j = await res.json().catch(() => ({}));
    setBusy(null);
    if (!res.ok) return setM(id, j.error ?? "No se pudo crear el proveedor.");
    setProvs((p) => [...p, { id_proveedor: j.id_proveedor, razon_social: razon, cuit: j.cuit }].sort((a, b) => a.razon_social.localeCompare(b.razon_social)));
    setM(id, `Proveedor creado (ID ${j.id_proveedor}) y asignado.`);
    setArchivos((a) => a.map((x) => x.id_archivo_drive === id ? { ...x, id_proveedor: j.id_proveedor } : x));
  }

  const header = (
    <div className="flex items-center justify-between gap-3">
      <div>
        <h1 className="text-xl font-semibold">Revisión de comprobantes</h1>
        {archivos.length > 0 && (
          <p className="text-xs text-muted mt-0.5">{archivos.length} pendiente{archivos.length !== 1 ? "s" : ""}</p>
        )}
      </div>
      <div className="flex flex-col items-end gap-1">
        <button
          className={btn + " border-accent font-semibold flex items-center gap-1.5"}
          onClick={escanearDrive}
          disabled={scanning}
        >
          {scanning ? (
            <><span className="animate-spin">⟳</span> Escaneando…</>
          ) : (
            <>⟳ Escanear Drive</>
          )}
        </button>
        {scanMsg && <p className="text-xs text-muted max-w-xs text-right">{scanMsg}</p>}
      </div>
    </div>
  );

  if (!archivos.length) return (
    <div className="space-y-4">
      {header}
      <p className="text-muted text-sm">No hay archivos pendientes de revisión. 🎉</p>
    </div>
  );

  return (
    <div className="space-y-4">
      {header}

      <div className="space-y-3">
        {archivos.map((a) => {
          const provAsig = provs.find((p) => p.id_proveedor === a.id_proveedor);
          return (
            <div key={a.id_archivo_drive} className="rounded-md border border-line bg-panel p-3 space-y-3">
              {/* Encabezado */}
              <div className="flex flex-wrap items-start gap-2">
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-sm truncate">{a.nombre}</p>
                  <p className="text-xs text-muted mt-0.5">
                    {a.fecha_documento ?? "—"} · N° {a.numero_comprobante ?? "—"}
                    {a.fecha_registro && <> · Registrado: {new Date(a.fecha_registro).toLocaleDateString("es-AR")}</>}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {a.confianza != null && (
                    <span
                      title="Seguridad del reconocimiento automático"
                      className={`rounded-full px-2 py-0.5 text-xs font-medium ${a.confianza >= 0.8 ? "bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200" : a.confianza >= 0.6 ? "bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200" : "bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200"}`}
                    >
                      Reconocimiento {Math.round(Number(a.confianza) * 100)}%
                    </span>
                  )}
                  {a.manuscrito && (
                    <span title="Documento con texto manuscrito" className="rounded-full px-2 py-0.5 text-xs font-medium bg-amber-100 text-amber-900 dark:bg-amber-900 dark:text-amber-200">
                      Manuscrito
                    </span>
                  )}
                  {a.tipo_documento && (
                    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${TIPO_BADGE[a.tipo_documento] ?? "bg-gray-100 text-gray-700"}`}>
                      {a.tipo_documento}
                    </span>
                  )}
                  <a
                    href={`https://drive.google.com/file/d/${a.id_archivo_drive}/view`}
                    target="_blank" rel="noopener noreferrer"
                    className="text-xs text-accent hover:underline"
                  >Ver en Drive ↗</a>
                </div>
              </div>

              {/* Proveedor actual */}
              <div className="text-sm">
                <span className="text-muted">Proveedor: </span>
                {provAsig
                  ? <span className="font-medium">{provAsig.razon_social} <span className="text-muted font-normal">({provAsig.cuit})</span></span>
                  : <span className="text-yellow-600 dark:text-yellow-400 font-medium">Sin asignar</span>
                }
              </div>

              {/* Acciones */}
              <div className="flex flex-wrap gap-2 items-end">
                {/* Asignar proveedor existente */}
                <div className="flex gap-2 items-center">
                  <select
                    className={input + " w-48"}
                    value={editProv[a.id_archivo_drive] ?? ""}
                    onChange={(e) => setEditProv((p) => ({ ...p, [a.id_archivo_drive]: Number(e.target.value) }))}
                  >
                    <option value="">Asignar proveedor…</option>
                    {provs.map((p) => <option key={p.id_proveedor} value={p.id_proveedor}>{p.razon_social}</option>)}
                  </select>
                  <button
                    className={btn}
                    disabled={busy === a.id_archivo_drive || !editProv[a.id_archivo_drive]}
                    onClick={() => asignarProveedor(a)}
                  >Asignar</button>
                </div>

                {/* Crear proveedor nuevo */}
                <div className="flex gap-2 items-center">
                  <input
                    className={input + " w-44"}
                    placeholder="Razón social nueva"
                    value={nuevaRazon[a.id_archivo_drive] ?? ""}
                    onChange={(e) => setNuevaRazon((c) => ({ ...c, [a.id_archivo_drive]: e.target.value }))}
                  />
                  <input
                    className={input + " w-36"}
                    placeholder="CUIT (11 dígitos)"
                    value={nuevoCuit[a.id_archivo_drive] ?? ""}
                    onChange={(e) => setNuevoCuit((c) => ({ ...c, [a.id_archivo_drive]: e.target.value }))}
                  />
                  <button
                    className={btn}
                    disabled={busy === a.id_archivo_drive || (nuevaRazon[a.id_archivo_drive] ?? "").trim().length < 2 || (nuevoCuit[a.id_archivo_drive]?.replace(/\D/g, "").length !== 11)}
                    onClick={() => crearYAsignar(a)}
                  >Crear y asignar</button>
                </div>

                {/* Marcar procesado */}
                <button
                  className={btn + " border-accent text-accent font-semibold"}
                  disabled={busy === a.id_archivo_drive}
                  onClick={() => marcarProcesado(a.id_archivo_drive)}
                >
                  {busy === a.id_archivo_drive ? "…" : "✓ Marcar procesado"}
                </button>
              </div>

              {msg[a.id_archivo_drive] && (
                <p className="text-xs text-muted border-t border-line pt-2">{msg[a.id_archivo_drive]}</p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
