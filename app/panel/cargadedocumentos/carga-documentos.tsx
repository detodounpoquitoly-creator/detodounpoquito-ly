"use client";

import { useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import { Camera, ExternalLink, FolderOpen, HardDrive } from "lucide-react";
import CargarLista from "../proveedores/cargar-lista";
import DriveElegir, { type ArchivoDriveElegido } from "./drive-elegir";
import CamaraDocumento from "./camara-documento";

type Prov = { id_proveedor: number; razon_social: string };
export type ReglaEfecto = { id_proveedor: number; tipo_comprobante: string; accion_cta_cte: string | null; accion_stock: string | null; accion_costo: string | null };
type Accion = "suma" | "resta" | "sin_accion";
type Efectos = { cta: Accion; stock: Accion; costo: Accion };
type CampoEfecto = keyof Efectos;

// Nombres de los tipos para los botones (los que no estén acá se muestran con guiones como espacios).
const NOMBRE_TIPO: Record<string, string> = {
  FACTURA_A: "Factura A", FACTURA_C: "Factura C", FACTURA_X: "Factura X", COMPROBANTE_X: "Comprobante X",
  NOTA_CREDITO_A: "Nota de crédito A", NOTA_CREDITO_X: "Nota de crédito X", NOTA_DEBITO_A: "Nota de débito A",
  REMITO: "Remito", TRANSFERENCIA: "Transferencia", RECIBO: "Recibo", PEDIDO: "Pedido",
};
const ORDEN_TIPO = Object.keys(NOMBRE_TIPO);
const nombreTipo = (t: string) => NOMBRE_TIPO[t] ?? t.replace(/_/g, " ").toLowerCase().replace(/^./, (c) => c.toUpperCase());
// Sin regla, la dirección sale del tipo: notas de crédito, recibos y transferencias restan.
const restaPorTipo = (t: string) => /NOTA_CREDITO|RECIBO|TRANSFERENCIA|PAGO/i.test(t);
const accion = (v: string | null | undefined): Accion => (v === "suma" || v === "resta" ? v : "sin_accion");
const TEXTO_EFECTO: Record<CampoEfecto, { titulo: string; suma: string; resta: string; no: string }> = {
  cta: { titulo: "Cuenta corriente", suma: "Suma deuda", resta: "Resta deuda", no: "No imputa" },
  stock: { titulo: "Stock", suma: "Suma stock", resta: "Resta stock", no: "No mueve" },
  costo: { titulo: "Costo", suma: "Aplica costo", resta: "Aplica costo", no: "No aplica" },
};

// Fotos: se achican antes de subirlas (lado mayor 2000 px, JPEG 85%). Se leen igual de bien y no pasan
// el límite de los lectores (Groq rechaza imágenes de más de 4 MB). Los PDF no se tocan.
const LADO_MAX = 2000;
async function achicarFoto(f: File): Promise<File> {
  if (!f.type.startsWith("image/") || f.type === "image/gif") return f;
  try {
    const bmp = await createImageBitmap(f);
    const escala = Math.min(1, LADO_MAX / Math.max(bmp.width, bmp.height));
    if (escala === 1 && f.size <= 1_500_000) { bmp.close(); return f; }
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * escala);
    c.height = Math.round(bmp.height * escala);
    const ctx = c.getContext("2d");
    if (!ctx) { bmp.close(); return f; }
    ctx.drawImage(bmp, 0, 0, c.width, c.height);
    bmp.close();
    const blob = await new Promise<Blob | null>((res) => c.toBlob(res, "image/jpeg", 0.85));
    if (!blob || blob.size >= f.size) return f;
    return new File([blob], f.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" });
  } catch { return f; }
}

// Artefacto «LISTAS» (Google Apps Script): la app completa de 5 pasos (OCR, mapeo de columnas, staging,
// edición y alta) cuando se quiere trabajar fuera del Tablero. Se abre en otra pestaña.
const LISTAS_APP = "https://script.google.com/macros/s/AKfycbwmtABBBnk7qfMVVlGUJLO9muB8VdazRwBW15ssiyLa1-9CxKTZJIYg5n8y7PTdxCj_lw/exec";

// Blanco, gris y negro. Botones grandes para dedo; la opción elegida queda en negro.
const PASO = "text-xs font-semibold uppercase tracking-[0.2em] text-neutral-500 dark:text-neutral-400";
const TIPO = "flex min-h-16 flex-col justify-center rounded-2xl border px-4 py-3 text-left text-base font-bold transition active:scale-[0.99] touch-manipulation";
const OPCION = "flex min-h-28 w-full flex-col items-start justify-between gap-2 rounded-2xl border p-4 text-left transition duration-200 ease-out active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-neutral-900 touch-manipulation";
const ELEGIDA = "border-neutral-900 bg-neutral-900 text-white dark:border-neutral-100 dark:bg-neutral-100 dark:text-neutral-900";
const NORMAL = "border-neutral-300 bg-white text-neutral-900 hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100 dark:hover:bg-neutral-800";
const ICONO = "grid size-12 place-items-center rounded-2xl";
const ICONO_NORMAL = "bg-neutral-200 text-neutral-800 dark:bg-neutral-800 dark:text-neutral-100";
const ICONO_ELEGIDO = "bg-white/15 dark:bg-black/10";
const PRINCIPAL = "min-h-14 rounded-2xl bg-neutral-900 px-6 py-3 text-base font-bold text-white hover:bg-neutral-800 disabled:opacity-40 dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-neutral-200 touch-manipulation";
const SECUNDARIO = "inline-flex min-h-14 items-center gap-2 rounded-2xl border border-neutral-300 px-5 py-3 text-base font-semibold hover:bg-neutral-100 disabled:opacity-40 dark:border-neutral-700 dark:hover:bg-neutral-800 touch-manipulation";
const CHIP = "rounded-xl border border-neutral-300 px-4 py-2 hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800 touch-manipulation";

export default function CargaDocumentos({
  proveedores,
  origenInicial,
  tipoInicial,
  proveedorInicial = "",
  reglas = [],
}: {
  proveedores: Prov[];
  // Regla de efectos por proveedor + tipo: precarga cuenta, stock y costo del bloque 4.
  reglas?: ReglaEfecto[];
  // Elección hecha desde el tablero o la URL: resalta cámara, archivo o Drive y precarga tipo/proveedor.
  origenInicial?: "camara" | "archivo" | "drive";
  tipoInicial?: "comprobante" | "lista";
  proveedorInicial?: string;
}) {
  const router = useRouter();
  // Archivo (PDF o foto guardada). La cámara tiene su propia pantalla y entrega una foto ya recortada.
  const fileRef = useRef<HTMLInputElement>(null);
  const [prov, setProv] = useState(proveedorInicial);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [camaraAbierta, setCamaraAbierta] = useState(false);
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
  // 4 · Efectos: tipo elegido ("" = lo decide la lectura automática) y efectos precargados con la regla.
  const [tipoComp, setTipoComp] = useState("");
  const [efectos, setEfectos] = useState<Efectos | null>(null);
  // Apagar algo que la regla tiene prendido pide confirmación (para no perder stock por un toque).
  const [confirmarApagar, setConfirmarApagar] = useState<CampoEfecto | null>(null);
  const reglasProv = useMemo(() => reglas.filter((r) => String(r.id_proveedor) === prov), [reglas, prov]);
  const tiposProv = useMemo(() => [...new Set(reglasProv.map((r) => r.tipo_comprobante))]
    .sort((a, b) => (ORDEN_TIPO.indexOf(a) + 1 || 99) - (ORDEN_TIPO.indexOf(b) + 1 || 99)), [reglasProv]);
  const reglaTipo = useMemo(() => reglasProv.find((r) => r.tipo_comprobante === tipoComp) ?? null, [reglasProv, tipoComp]);
  const sugeridos: Efectos | null = useMemo(() => (tipoComp
    ? { cta: accion(reglaTipo?.accion_cta_cte), stock: accion(reglaTipo?.accion_stock), costo: reglaTipo?.accion_costo === "suma" ? "suma" : "sin_accion" }
    : null), [tipoComp, reglaTipo]);

  function elegirProv(v: string) {
    setProv(v); setTipoComp(""); setEfectos(null); setConfirmarApagar(null);
  }
  function elegirTipoComp(t: string) {
    setConfirmarApagar(null);
    if (!t || t === tipoComp) { setTipoComp(""); setEfectos(null); return; }
    const r = reglasProv.find((x) => x.tipo_comprobante === t);
    setTipoComp(t);
    setEfectos({ cta: accion(r?.accion_cta_cte), stock: accion(r?.accion_stock), costo: r?.accion_costo === "suma" ? "suma" : "sin_accion" });
  }
  // Prender: con la dirección de la regla o, sin regla, la del tipo. Apagar lo que la regla prende: pide «¿seguro?».
  function tocarEfecto(campo: CampoEfecto, prender: boolean) {
    if (!efectos) return;
    if (!prender && efectos[campo] !== "sin_accion" && sugeridos && sugeridos[campo] !== "sin_accion") {
      setConfirmarApagar(campo); return;
    }
    const dir: Accion = campo === "costo" ? "suma" : (sugeridos && sugeridos[campo] !== "sin_accion" ? sugeridos[campo] : (restaPorTipo(tipoComp) ? "resta" : "suma"));
    setEfectos({ ...efectos, [campo]: prender ? dir : "sin_accion" });
    setConfirmarApagar(null);
  }
  function apagarConfirmado() {
    if (!efectos || !confirmarApagar) return;
    setEfectos({ ...efectos, [confirmarApagar]: "sin_accion" });
    setConfirmarApagar(null);
  }
  const elegidos = tipoComp && efectos ? { tipo_comprobante: tipoComp, efectos } : {};
  const sinRenglones = !!efectos && efectos.stock === "sin_accion" && efectos.costo === "sin_accion";

  // Explorador de Drive (solo comprobantes: una lista se carga desde el archivo).
  const [driveAbierto, setDriveAbierto] = useState(origenInicial === "drive");

  // Hash SHA-256 del archivo: sirve para detectar el mismo documento cargado de nuevo.
  async function hashDe(f: File): Promise<string | null> {
    try {
      const d = await crypto.subtle.digest("SHA-256", await f.arrayBuffer());
      return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
    } catch { return null; }
  }

  // Hash del archivo tal como llegó (antes de achicarlo): es el que detecta el mismo documento cargado de nuevo.
  const [hashOriginal, setHashOriginal] = useState<string | null>(null);

  async function elegir(original: File | null) {
    setMsg("");
    setDriveElegido(null);
    setYaCargado(null);
    const hash = original ? await hashDe(original) : null;
    setHashOriginal(hash);
    const f = original ? await achicarFoto(original) : null;
    setFile(f);
    if (preview) URL.revokeObjectURL(preview);
    setPreview(f && f.type.startsWith("image/") ? URL.createObjectURL(f) : null);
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
    if (fileRef.current) fileRef.current.value = "";
  }

  function cambiarTipo(t: "comprobante" | "lista") {
    setTipo(t);
    setMsg("");
  }

  // Nada se bloquea por falta de datos: el botón avisa qué falta.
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
      // El lector principal es Gemini: se avisa cuando se usó así (sirve para saber con qué se leyó).
      setMsg(`Se leyeron ${j.filas} productos${j.lector === "gemini" ? " (leído con Gemini)" : ""}${j.observaciones ? ` (${j.observaciones})` : ""}. Revisá y simulá.`);
      setModalLista(true);
    } finally { setBusy(false); }
  }

  // «Continuar»: crea el borrador y abre el comprobante. Si el archivo ya estaba cargado, abre ese.
  async function crearBorrador() {
    if (!prov) return setMsg("Elegí el proveedor.");
    if (driveElegido && !file) return void crearDesdeDrive(driveElegido);
    if (!file) return setMsg("Sacá la foto o elegí el archivo.");
    if (yaCargado) {
      setMsg(`Ese archivo ya se cargó como ${yaCargado.numero_comprobante} (${yaCargado.estado}). Lo abrimos.`);
      router.push(`/panel/ingreso/comprobantes/${yaCargado.id_comprobante}`);
      return;
    }
    setBusy(true); setMsg("");
    try {
      const fd = new FormData();
      fd.append("archivo", file);
      const up = await fetch("/api/admin/comprobantes/subir", { method: "POST", body: fd });
      const upData = await up.json().catch(() => ({}));
      if (!up.ok) { setMsg(upData.error ?? "No se pudo subir el archivo"); return; }

      const hash = hashOriginal ?? await hashDe(file);
      const r = await fetch("/api/admin/comprobantes/borrador", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id_proveedor: Number(prov), imagen_path: upData.path, ...(hash ? { hash_archivo: hash } : {}), ...elegidos }),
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
    const lec = await fetch(`/api/admin/comprobantes/${idComp}/extraer`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mantener: !!tipoComp }),
    });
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
        body: JSON.stringify({ id_proveedor: Number(prov), id_archivo_drive: archivo.id, ...elegidos }),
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
    <div className="space-y-6 rounded-3xl border border-neutral-300 bg-white p-5 sm:p-6 dark:border-neutral-700 dark:bg-neutral-900">
      {/* 1 · Tipo de documento */}
      <section className="space-y-2">
        <p className={PASO}>1 · Tipo de documento</p>
        <div className="grid grid-cols-2 gap-3">
          <button type="button" aria-pressed={tipo === "comprobante"} onClick={() => cambiarTipo("comprobante")}
            className={`${TIPO} ${tipo === "comprobante" ? ELEGIDA : NORMAL}`}>
            Comprobante
            <span className="mt-0.5 text-xs font-normal opacity-80">Va a Ingresos</span>
          </button>
          <button type="button" aria-pressed={tipo === "lista"} onClick={() => cambiarTipo("lista")}
            className={`${TIPO} ${tipo === "lista" ? ELEGIDA : NORMAL}`}>
            Lista de precios
            <span className="mt-0.5 text-xs font-normal opacity-80">Va a Listas</span>
          </button>
        </div>
      </section>

      {/* 2 · Foto o archivo. El archivo elegido o la foto recortada aparecen debajo. */}
      <section className="space-y-3">
        <p className={PASO}>2 · Foto o archivo</p>
        <div className={`grid gap-3 ${tipo === "comprobante" ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}>
          <button type="button" onClick={() => setCamaraAbierta(true)} className={`${OPCION} ${camElegida ? ELEGIDA : NORMAL}`}>
            <span className={`${ICONO} ${camElegida ? ICONO_ELEGIDO : ICONO_NORMAL}`}><Camera size={24} /></span>
            <span>
              <span className="block text-lg font-bold">Abrir cámara</span>
              <span className={`mt-0.5 block text-sm ${camElegida ? "opacity-80" : "text-neutral-500 dark:text-neutral-400"}`}>Sacar la foto ahora</span>
            </span>
          </button>
          <button type="button" onClick={() => fileRef.current?.click()} className={`${OPCION} ${archElegida ? ELEGIDA : NORMAL}`}>
            <span className={`${ICONO} ${archElegida ? ICONO_ELEGIDO : ICONO_NORMAL}`}><FolderOpen size={24} /></span>
            <span>
              <span className="block text-lg font-bold">Buscar archivo</span>
              <span className={`mt-0.5 block text-sm ${archElegida ? "opacity-80" : "text-neutral-500 dark:text-neutral-400"}`}>PDF o foto guardada</span>
            </span>
          </button>
          {tipo === "comprobante" && (
            <button type="button" onClick={() => setDriveAbierto(true)} className={`${OPCION} ${driveElegida ? ELEGIDA : NORMAL}`}>
              <span className={`${ICONO} ${driveElegida ? ICONO_ELEGIDO : ICONO_NORMAL}`}><HardDrive size={24} /></span>
              <span>
                <span className="block text-lg font-bold">Buscar en Drive</span>
                <span className={`mt-0.5 block text-sm ${driveElegida ? "opacity-80" : "text-neutral-500 dark:text-neutral-400"}`}>Ya está subido</span>
              </span>
            </button>
          )}
        </div>
        <input ref={fileRef} type="file" accept="image/*,application/pdf" className="hidden"
          onChange={(e) => elegir(e.target.files?.[0] ?? null)} />
        <p className="text-xs text-neutral-500 dark:text-neutral-400">
          En una compu sin cámara, «Abrir cámara» pide el archivo: no se rompe nada.
        </p>

        {file && (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="min-w-0 flex-1 truncate text-neutral-600 dark:text-neutral-300">
              {file.name} ({file.type.startsWith("image/") ? "foto" : "archivo"}, {(file.size / 1024 / 1024).toFixed(1)} MB)
            </span>
            <button type="button" onClick={descartar} className={CHIP}>Descartar</button>
          </div>
        )}

        {driveElegido && !file && (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="min-w-0 flex-1 truncate text-neutral-600 dark:text-neutral-300">{driveElegido.name} (Drive)</span>
            <button type="button" onClick={() => setDriveElegido(null)} className={CHIP}>Descartar</button>
          </div>
        )}

        {yaCargado && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-neutral-300 bg-neutral-100 p-3 text-sm dark:border-neutral-700 dark:bg-neutral-800">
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
          <div className="rounded-xl border border-neutral-300 p-2 dark:border-neutral-700">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={preview} alt="Vista previa" className="mx-auto max-h-80 rounded" />
          </div>
        )}
      </section>

      {/* 3 · Proveedor: después del documento, porque el archivo define qué se carga. */}
      <section className="space-y-2">
        <label className="block">
          <span className={PASO}>3 · Proveedor</span>
          <select value={prov} onChange={(e) => elegirProv(e.target.value)}
            className="mt-2 w-full rounded-2xl border border-neutral-300 bg-white px-3 py-3 text-base text-neutral-900 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100">
            <option value="">Elegí el proveedor</option>
            {proveedores.map((p) => <option key={p.id_proveedor} value={p.id_proveedor}>{p.razon_social}</option>)}
          </select>
        </label>
        {!prov && <p className="text-xs text-neutral-500 dark:text-neutral-400">Se puede elegir después, pero hace falta para crear el borrador.</p>}
      </section>

      {/* 4 · Efectos: precargados con la regla del proveedor para el tipo elegido; se toca solo la excepción. */}
      {tipo === "comprobante" && (
        <section className="space-y-3">
          <p className={PASO}>4 · Tipo y efectos</p>
          {!prov ? (
            <p className="text-sm text-neutral-600 dark:text-neutral-300">Elegí el proveedor para ver sus tipos y efectos.</p>
          ) : (
            <>
              <div className="flex flex-wrap gap-2">
                <button type="button" aria-pressed={!tipoComp} onClick={() => elegirTipoComp("")}
                  className={`min-h-12 rounded-2xl border px-4 py-2 text-sm font-bold touch-manipulation ${!tipoComp ? ELEGIDA : NORMAL}`}>
                  Que lo lea el sistema
                </button>
                {tiposProv.map((t) => (
                  <button key={t} type="button" aria-pressed={tipoComp === t} onClick={() => elegirTipoComp(t)}
                    className={`min-h-12 rounded-2xl border px-4 py-2 text-sm font-bold touch-manipulation ${tipoComp === t ? ELEGIDA : NORMAL}`}>
                    {nombreTipo(t)}
                  </button>
                ))}
              </div>
              {!tipoComp && (
                <p className="text-sm text-neutral-600 dark:text-neutral-300">
                  {tiposProv.length
                    ? "Si elegís el tipo, los efectos se precargan con la regla del proveedor y podés cambiar la excepción."
                    : "Este proveedor no tiene reglas de efectos: el tipo y los efectos los toma la lectura y los ves en el comprobante."}
                </p>
              )}
              {tipoComp && efectos && (
                <div className="space-y-2">
                  {(["cta", "stock", "costo"] as CampoEfecto[]).map((campo) => {
                    const t = TEXTO_EFECTO[campo];
                    const prendido = efectos[campo] !== "sin_accion";
                    const dirSi: Accion = prendido ? efectos[campo]
                      : sugeridos && sugeridos[campo] !== "sin_accion" ? sugeridos[campo]
                      : campo !== "costo" && restaPorTipo(tipoComp) ? "resta" : "suma";
                    const textoSi = dirSi === "resta" ? t.resta : t.suma;
                    const distinto = sugeridos && efectos[campo] !== sugeridos[campo];
                    return (
                      <div key={campo} className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2">
                        <span className="text-sm font-semibold">
                          {t.titulo}
                          {distinto && <span className="ml-2 text-xs font-normal text-neutral-500 dark:text-neutral-400">(cambiado: la regla dice {sugeridos && sugeridos[campo] === "sin_accion" ? t.no.toLowerCase() : (sugeridos && sugeridos[campo] === "resta" ? t.resta : t.suma).toLowerCase()})</span>}
                        </span>
                        <button type="button" aria-pressed={prendido} onClick={() => tocarEfecto(campo, true)}
                          className={`min-h-12 min-w-32 rounded-xl border px-3 py-2 text-sm font-bold touch-manipulation ${prendido ? ELEGIDA : NORMAL}`}>
                          {textoSi}
                        </button>
                        <button type="button" aria-pressed={!prendido} onClick={() => tocarEfecto(campo, false)}
                          className={`min-h-12 min-w-28 rounded-xl border px-3 py-2 text-sm font-bold touch-manipulation ${!prendido ? ELEGIDA : NORMAL}`}>
                          {t.no}
                        </button>
                      </div>
                    );
                  })}
                  {confirmarApagar && (
                    <div role="alertdialog" className="flex flex-wrap items-center gap-2 rounded-2xl border border-neutral-900 bg-neutral-100 p-3 text-sm dark:border-neutral-100 dark:bg-neutral-800">
                      <span className="min-w-0 flex-1 font-semibold">
                        {`Esta ${nombreTipo(tipoComp).toLowerCase()} normalmente ${sugeridos?.[confirmarApagar] === "resta" ? TEXTO_EFECTO[confirmarApagar].resta.toLowerCase() : TEXTO_EFECTO[confirmarApagar].suma.toLowerCase()}. ¿Seguro que lo apagás?`}
                      </span>
                      <button type="button" onClick={apagarConfirmado} className="min-h-11 rounded-xl bg-neutral-900 px-4 py-2 font-semibold text-white dark:bg-neutral-100 dark:text-neutral-900 touch-manipulation">Sí, apagar</button>
                      <button type="button" onClick={() => setConfirmarApagar(null)} className={CHIP}>No, dejarlo</button>
                    </div>
                  )}
                  {!reglaTipo && <p className="text-xs text-neutral-500 dark:text-neutral-400">Sin regla para este tipo: elegí los efectos a mano.</p>}
                  {sinRenglones && (
                    <p className="text-sm text-neutral-600 dark:text-neutral-300">Sin stock ni costo: el comprobante pide solo fecha, número y total, sin renglones.</p>
                  )}
                </div>
              )}
            </>
          )}
        </section>
      )}

      {/* Acción: siempre disponible; si falta algo, el mensaje dice qué. */}
      {tipo === "comprobante" ? (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <button onClick={crearBorrador} disabled={busy} className={`${PRINCIPAL} sm:min-w-56`}>
            {busy ? "Subiendo…" : "Continuar"}
          </button>
          <span className="text-sm text-neutral-600 dark:text-neutral-300">Crea el borrador y abre el comprobante para completarlo.</span>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
            <button onClick={leerLista} disabled={busy} className={`${PRINCIPAL} sm:min-w-56`}>
              {busy ? "Leyendo la lista…" : "Continuar: leer la lista"}
            </button>
            <button type="button" onClick={() => { if (!prov) return setMsg("Elegí el proveedor."); setModalLista(true); }}
              className={SECUNDARIO} title="Pegar o elegir un CSV a mano, sin leer un archivo">
              Cargar lista a mano
            </button>
            <a href={LISTAS_APP} target="_blank" rel="noreferrer"
              className={SECUNDARIO} title="Abrir la app LISTAS (5 pasos: leer, mapear columnas, revisar, editar y dar de alta)">
              <ExternalLink size={18} /> Abrir LISTAS
            </a>
          </div>
          <p className="text-sm text-neutral-600 dark:text-neutral-300">
            Se lee el archivo, se simula con las reglas de precios y se vincula a productos; no se escribe nada hasta Aplicar.
            Los renglones aparecen en Listas. Si el proveedor es nuevo, crealo desde Proveedores.
          </p>
        </div>
      )}

      {msg && <p role="status" className="text-sm font-semibold">{msg}</p>}

      {modalLista && prov && (() => {
        const p = proveedores.find((x) => String(x.id_proveedor) === prov);
        if (!p) return null;
        return <CargarLista proveedor={p} textoInicial={textoLista || undefined} ivaInicial={ivaLista} fechaInicial={fechaLista} onCerrar={() => { setModalLista(false); setTextoLista(""); }}
          onListo={() => { setModalLista(false); setMsg("Lista cargada. Los renglones ya están en Listas."); }} />;
      })()}

      {driveAbierto && (
        <DriveElegir onElegir={crearDesdeDrive} onCerrar={() => setDriveAbierto(false)} />
      )}

      {camaraAbierta && (
        <CamaraDocumento
          onUsar={(f) => { setCamaraAbierta(false); void elegir(f); }}
          onCerrar={() => setCamaraAbierta(false)}
          // Sin cámara o sin permiso: el botón de la pantalla abre el explorador (acción del usuario, no automática).
          onSinCamara={() => { setCamaraAbierta(false); fileRef.current?.click(); }}
        />
      )}
    </div>
  );
}
