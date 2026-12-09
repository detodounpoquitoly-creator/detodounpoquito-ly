"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Camera, ExternalLink, FolderOpen, HardDrive } from "lucide-react";
import CargarLista from "../proveedores/cargar-lista";
import DriveElegir, { type ArchivoDriveElegido } from "./drive-elegir";

type Prov = { id_proveedor: number; razon_social: string };

// Artefacto «LISTAS» (Google Apps Script): la app completa de 5 pasos (OCR, mapeo de columnas, staging,
// edición y alta) cuando se quiere trabajar fuera del Tablero. Se abre en otra pestaña.
const LISTAS_APP = "https://script.google.com/macros/s/AKfycbwmtABBBnk7qfMVVlGUJLO9muB8VdazRwBW15ssiyLa1-9CxKTZJIYg5n8y7PTdxCj_lw/exec";

// Botón grande para dedo: cámara o archivo. El elegido desde el tablero queda en negro.
const OPCION = "flex min-h-28 w-full flex-col items-start justify-between gap-2 rounded-2xl border p-4 text-left transition duration-200 ease-out active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-fg touch-manipulation";
const OPCION_ELEGIDA = "border-neutral-900 bg-neutral-900 text-white dark:border-neutral-100 dark:bg-neutral-100 dark:text-neutral-900";
const OPCION_NORMAL = "border-line bg-panel hover:bg-hover";

export default function CargaDocumentos({
  proveedores,
  origenInicial,
  tipoInicial,
  proveedorInicial = "",
}: {
  proveedores: Prov[];
  // Elección hecha en el cartel del tablero: resalta cámara, archivo o Drive y precarga tipo/proveedor.
  origenInicial?: "camara" | "archivo" | "drive";
  tipoInicial?: "comprobante" | "lista";
  proveedorInicial?: string;
}) {
  const router = useRouter();
  // Dos entradas separadas: la cámara (celular/tablet) y el archivo (PDF o foto ya guardada).
  const camRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [prov, setProv] = useState(proveedorInicial);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  // Archivo de Drive elegido que todavía no se convirtió en borrador (falta el proveedor).
  const [driveElegido, setDriveElegido] = useState<ArchivoDriveElegido | null>(null);
  // Hash del archivo local: si ya hay un comprobante con el mismo, no se crea otro.
  const [yaCargado, setYaCargado] = useState<{ id_comprobante: number; numero_comprobante: string; estado: string } | null>(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  // Ly: la carga se conecta con las 3 vistas: comprobante -> Ingresos, lista -> Listas, proveedor -> Proveedores.
  const [tipo, setTipo] = useState<"comprobante" | "lista">(tipoInicial ?? "comprobante");
  const [modalLista, setModalLista] = useState(false);
  const [textoLista, setTextoLista] = useState("");
  const [ivaLista, setIvaLista] = useState<boolean | null>(null);
  const [fechaLista, setFechaLista] = useState<string | null>(null);
  // Explorador de Drive (solo comprobantes: una lista se carga desde el archivo).
  const [driveAbierto, setDriveAbierto] = useState(false);

  // Si se entró desde el cartel del tablero con «Buscar en Drive», se abre el explorador solo
  // (aunque falte el proveedor: se puede buscar el archivo y el proveedor se pide al crear el borrador).
  useEffect(() => {
    if (origenInicial === "drive") setDriveAbierto(true);
  }, [origenInicial]);

  // Hash SHA-256 del archivo: sirve para detectar el mismo documento cargado de nuevo.
  async function hashDe(f: File): Promise<string | null> {
    try {
      const d = await crypto.subtle.digest("SHA-256", await f.arrayBuffer());
      return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
    } catch { return null; }
  }

  async function elegir(f: File | null) {
    setMsg("");
    setDriveElegido(null);
    setYaCargado(null);
    setFile(f);
    if (preview) URL.revokeObjectURL(preview);
    setPreview(f && f.type.startsWith("image/") ? URL.createObjectURL(f) : null);
    const hash = f ? await hashDe(f) : null;
    if (!hash) return;
    // Solo avisa si la ruta de control respondió (si falta la migración, sigue sin bloquear).
    try {
      const r = await fetch(`/api/admin/comprobantes/duplicado?hash=${hash}`);
      const j = await r.json().catch(() => ({}));
      if (r.ok && j.existe && j.comprobante) setYaCargado(j.comprobante);
    } catch { /* sin conexión al control: no se bloquea la carga */ }
  }

  function descartar() {
    void elegir(null);
    if (camRef.current) camRef.current.value = "";
    if (fileRef.current) fileRef.current.value = "";
  }

  async function leerLista() {
    if (!prov) return setMsg("Elegí el proveedor.");
    if (!file) return setMsg("Sacá la foto o elegí el archivo.");
    setBusy(true); setMsg("Leyendo la lista…");
    try {
      const fd = new FormData();
      fd.append("archivo", file);
      const r = await fetch("/api/admin/listas/leer", { method: "POST", body: fd });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setMsg(j.rechazar ? `Documento rechazado. ${j.motivo}` : (j.error ?? "No se pudo leer la lista")); return; }
      setFechaLista(j.fecha_lista ?? null);
      setTextoLista(j.texto ?? "");
      setIvaLista(j.precios_con_iva ?? null);
      // Si el lector principal no pudo y se usó el respaldo, se dice: sirve para saber con qué se leyó.
      setMsg(`Se leyeron ${j.filas} productos${j.lector === "gemini" ? " (con el lector de respaldo)" : ""}${j.observaciones ? ` (${j.observaciones})` : ""}. Revisá y simulá.`);
      setModalLista(true);
    } finally { setBusy(false); }
  }

  async function crearBorrador() {
    if (!prov) return setMsg("Elegí el proveedor.");
    if (driveElegido && !file) return void crearDesdeDrive(driveElegido);
    if (!file) return setMsg("Sacá la foto o elegí el archivo.");
    if (yaCargado) return setMsg(`Ese archivo ya se cargó como ${yaCargado.numero_comprobante} (${yaCargado.estado}). AbrÍ ese comprobante en vez de cargarlo de nuevo.`);
    setBusy(true); setMsg("");
    try {
      const fd = new FormData();
      fd.append("archivo", file);
      const up = await fetch("/api/admin/comprobantes/subir", { method: "POST", body: fd });
      const upData = await up.json().catch(() => ({}));
      if (!up.ok) { setMsg(upData.error ?? "No se pudo subir el archivo"); return; }

      const hash = await hashDe(file);
      const r = await fetch("/api/admin/comprobantes/borrador", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id_proveedor: Number(prov), imagen_path: upData.path, ...(hash ? { hash_archivo: hash } : {}) }),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) { setMsg(data.error ?? "No se pudo crear el borrador"); return; }
      await leerYAbrir(data.id_comprobante);
    } finally {
      setBusy(false);
    }
  }

  // Paso 1: el sistema lee el documento y completa los datos; si no puede, el borrador queda vacío para completar a mano.
  // Si el comprobante ya existía (duplicado), se borra este borrador vacío y se abre el original.
  async function leerYAbrir(idComp: number) {
    setMsg("Leyendo el documento…");
    const lec = await fetch(`/api/admin/comprobantes/${idComp}/extraer`, { method: "POST" });
    const lecData = await lec.json().catch(() => ({}));
    if (lec.ok && lecData.documento === "lista") {
      setMsg("El documento es una lista de precios: usá el tipo \"Lista de precios\".");
      return;
    }
    if (lecData.duplicado && lecData.id_existente) {
      // Este borrador nació repetido y nunca se podrá guardar: se borra (no toca el original) y se abre el existente.
      await fetch(`/api/admin/comprobantes/${idComp}/borrar-borrador`, { method: "POST" });
      setMsg(`Ese comprobante ya estaba cargado (${lecData.numero ?? "mismo número"}): lo abrimos.`);
      router.push(`/panel/ingreso/comprobantes/${lecData.id_existente}`);
      return;
    }
    // Si el lector no pudo leer el documento (sin clave, error del modelo, etc.), se avisa en la pantalla del
    // comprobante para completarlo a mano: el borrador y la imagen igual quedan guardados.
    const aviso = !lec.ok && lecData.error
      ? `?aviso=lectura&motivo=${encodeURIComponent(String(lecData.error).slice(0, 200))}`
      : "";
    router.push(`/panel/ingreso/comprobantes/${idComp}${aviso}`);
  }

  // Desde Drive: el servidor baja el archivo, lo copia al bucket y crea el borrador (con id_archivo_drive).
  // Sin proveedor se puede elegir el archivo: queda en pantalla y el borrador se crea cuando lo elijas.
  async function crearDesdeDrive(archivo: ArchivoDriveElegido) {
    if (!prov) { setDriveAbierto(false); setDriveElegido(archivo); setMsg("Elegí el proveedor para crear el borrador."); return; }
    setDriveAbierto(false);
    setDriveElegido(null);
    setBusy(true); setMsg("Trayendo el archivo de Drive…");
    try {
      const r = await fetch("/api/admin/comprobantes/desde-drive", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id_proveedor: Number(prov), id_archivo_drive: archivo.id }),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) { setMsg(data.error ?? "No se pudo crear el borrador desde Drive"); return; }
      // Si el archivo ya tenía comprobante, se abre ese para no duplicar.
      if (data.existente) {
        setMsg("Ese archivo ya tenía un comprobante: lo abrimos.");
        router.push(`/panel/ingreso/comprobantes/${data.id_comprobante}`);
        return;
      }
      await leerYAbrir(data.id_comprobante);
    } finally {
      setBusy(false);
    }
  }

  const camElegida = origenInicial === "camara";
  const archElegida = origenInicial === "archivo";
  const driveElegida = origenInicial === "drive";

  return (
    <div className="space-y-4 rounded-2xl border border-line bg-panel p-5 sm:p-6">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-medium">Tipo de documento</span>
        <select value={tipo} onChange={(e) => { setTipo(e.target.value as "comprobante" | "lista"); setMsg(""); }}
          className="rounded-xl border border-line bg-panel px-3 py-3 text-base">
          <option value="comprobante">Comprobante → Ingresos</option>
          <option value="lista">Lista de precios → Listas</option>
        </select>
      </div>

      {/* Proveedor: primero el proveedor, después de dónde sale el archivo. */}
      <label className="block text-sm">
        Proveedor
        <select value={prov} onChange={(e) => setProv(e.target.value)}
          className="mt-1 w-full rounded-xl border border-line bg-panel px-3 py-3 text-base">
          <option value="">Elegí el proveedor</option>
          {proveedores.map((p) => <option key={p.id_proveedor} value={p.id_proveedor}>{p.razon_social}</option>)}
        </select>
      </label>
      {!prov && <p className="text-xs text-muted">Se puede elegir después, pero hace falta para crear el borrador.</p>}

      {/* Entradas ocultas: los botones grandes de abajo son los que abren cámara o archivo. */}
      <input ref={camRef} type="file" accept="image/*" capture="environment" className="hidden"
        onChange={(e) => elegir(e.target.files?.[0] ?? null)} />
      <input ref={fileRef} type="file" accept="image/*,application/pdf" className="hidden"
        onChange={(e) => elegir(e.target.files?.[0] ?? null)} />

      <div>
        <p className="mb-2 text-sm font-medium">¿De dónde sale el documento?</p>
        <div className={`grid gap-3 ${tipo === "comprobante" ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}>
          <button type="button" onClick={() => camRef.current?.click()}
            className={`${OPCION} ${camElegida ? OPCION_ELEGIDA : OPCION_NORMAL}`}>
            <span className={`grid size-12 place-items-center rounded-2xl ${camElegida ? "bg-white/15 dark:bg-black/10" : "bg-neutral-200 text-neutral-800 dark:bg-neutral-800 dark:text-neutral-100"}`}>
              <Camera size={24} />
            </span>
            <span>
              <span className="block text-lg font-bold">Abrir cámara</span>
              <span className={`mt-0.5 block text-sm ${camElegida ? "opacity-80" : "text-muted"}`}>Sacar la foto ahora</span>
            </span>
          </button>
          <button type="button" onClick={() => fileRef.current?.click()}
            className={`${OPCION} ${archElegida ? OPCION_ELEGIDA : OPCION_NORMAL}`}>
            <span className={`grid size-12 place-items-center rounded-2xl ${archElegida ? "bg-white/15 dark:bg-black/10" : "bg-neutral-200 text-neutral-800 dark:bg-neutral-800 dark:text-neutral-100"}`}>
              <FolderOpen size={24} />
            </span>
            <span>
              <span className="block text-lg font-bold">Buscar archivo</span>
              <span className={`mt-0.5 block text-sm ${archElegida ? "opacity-80" : "text-muted"}`}>PDF o foto guardada</span>
            </span>
          </button>
          {tipo === "comprobante" && (
            <button type="button" onClick={() => setDriveAbierto(true)}
              className={`${OPCION} ${driveElegida ? OPCION_ELEGIDA : OPCION_NORMAL}`}>
              <span className={`grid size-12 place-items-center rounded-2xl ${driveElegida ? "bg-white/15 dark:bg-black/10" : "bg-neutral-200 text-neutral-800 dark:bg-neutral-800 dark:text-neutral-100"}`}>
                <HardDrive size={24} />
              </span>
              <span>
                <span className="block text-lg font-bold">Buscar en Drive</span>
                <span className={`mt-0.5 block text-sm ${driveElegida ? "opacity-80" : "text-muted"}`}>Ya está subido</span>
              </span>
            </button>
          )}
        </div>
        <p className="mt-2 text-xs text-muted">
          En una compu sin cámara, «Abrir cámara» abre el explorador de archivos: no se rompe nada.
        </p>
      </div>

      {file && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="min-w-0 flex-1 truncate text-muted">
            {file.name} ({file.type.startsWith("image/") ? "foto" : "archivo"}, {(file.size / 1024 / 1024).toFixed(1)} MB)
          </span>
          <button type="button" onClick={descartar} className="rounded-xl border border-line px-4 py-2 hover:bg-hover touch-manipulation">
            Descartar
          </button>
        </div>
      )}

      {driveElegido && !file && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="min-w-0 flex-1 truncate text-muted">{driveElegido.name} (Drive)</span>
          <button type="button" onClick={() => setDriveElegido(null)} className="rounded-xl border border-line px-4 py-2 hover:bg-hover touch-manipulation">
            Descartar
          </button>
        </div>
      )}

      {yaCargado && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-hover p-3 text-sm">
          <span className="min-w-0 flex-1">
            Este archivo ya se cargó como <strong>{yaCargado.numero_comprobante}</strong> ({yaCargado.estado}).
          </span>
          <a href={`/panel/ingreso/comprobantes/${yaCargado.id_comprobante}`}
            className="rounded-xl bg-neutral-900 px-4 py-2 font-semibold text-white dark:bg-neutral-100 dark:text-neutral-900 touch-manipulation">
            Abrir ese comprobante
          </a>
        </div>
      )}

      {preview && (
        <div className="rounded-xl border border-line p-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={preview} alt="Vista previa" className="mx-auto max-h-80 rounded" />
        </div>
      )}

      {tipo === "comprobante" ? (
        <div className="flex flex-wrap items-center gap-3">
          <button onClick={crearBorrador} disabled={busy || !!yaCargado} className="min-h-12 rounded-xl bg-neutral-900 px-5 py-3 text-sm font-semibold text-white hover:bg-neutral-800 disabled:opacity-40 dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-neutral-200 touch-manipulation">
            {busy ? "Subiendo…" : "Crear borrador y completar"}
          </button>
          <span className="text-xs text-muted">Después completás tipo, número, fecha, totales e ítems, y aprobás. Los renglones se ven en Ingresos.</span>
        </div>
      ) : (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-3">
            <button onClick={leerLista} disabled={busy || !file || !prov} className="min-h-12 rounded-xl bg-neutral-900 px-5 py-3 text-sm font-semibold text-white hover:bg-neutral-800 disabled:opacity-40 dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-neutral-200 touch-manipulation">
              {busy ? "Leyendo la lista…" : "Leer la lista y cargarla"}
            </button>
            <button type="button" disabled={!prov} onClick={() => setModalLista(true)}
              className="min-h-12 rounded-xl border border-line px-4 py-3 text-sm font-semibold hover:bg-hover disabled:opacity-40 touch-manipulation"
              title="Pegar o elegir un CSV a mano, sin leer un archivo">
              Cargar lista a mano
            </button>
            <a href={LISTAS_APP} target="_blank" rel="noreferrer"
              className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-line px-4 py-3 text-sm font-semibold hover:bg-hover touch-manipulation"
              title="Abrir la app LISTAS (5 pasos: leer, mapear columnas, revisar, editar y dar de alta)">
              <ExternalLink size={18} />
              Abrir LISTAS
            </a>
          </div>
          <span className="block text-xs text-muted">Se lee el archivo, se simula con las reglas de precios y se vincula a productos; no se escribe nada hasta Aplicar.</span>
          <p className="text-sm text-muted">Los renglones aparecen en Listas. Si el proveedor es nuevo, crealo desde Proveedores. «Abrir LISTAS» lleva a la app completa en otra pestaña.</p>
        </div>
      )}
      {msg && <p className="text-sm font-semibold">{msg}</p>}
      {modalLista && prov && (() => {
        const p = proveedores.find((x) => String(x.id_proveedor) === prov);
        if (!p) return null;
        return <CargarLista proveedor={p} textoInicial={textoLista || undefined} ivaInicial={ivaLista} fechaInicial={fechaLista} onCerrar={() => { setModalLista(false); setTextoLista(""); }}
          onListo={() => { setModalLista(false); setMsg("Lista cargada. Los renglones ya están en Listas."); }} />;
      })()}
      {driveAbierto && (
        <DriveElegir onElegir={crearDesdeDrive} onCerrar={() => setDriveAbierto(false)} />
      )}
    </div>
  );
}
