"use client";

// Explorador de Drive para la carga de comprobantes. Solo lectura: elige un PDF o una foto
// que ya está en Drive y la pantalla de carga lo copia al borrador.
import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronRight, FileText, Folder, HardDrive, Image as ImageIcon, Loader2, Search, X } from "lucide-react";

export type ArchivoDriveElegido = { id: string; name: string; mimeType: string; modifiedTime: string; size?: string; ya_cargado?: { id_comprobante: number; estado: string } | null };
type Carpeta = { id: string; name: string };

const soportado = (mime: string) => mime === "application/pdf" || mime.startsWith("image/");
const tipoTexto = (mime: string) => (mime === "application/pdf" ? "PDF" : mime.startsWith("image/") ? "Imagen" : "No admitido");
const fecha = (iso: string) => {
  const d = new Date(iso);
  return isNaN(d.getTime()) ? "—" : d.toLocaleDateString("es-AR");
};
const tamano = (s?: string) => {
  const n = Number(s);
  if (!n) return "";
  return n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;
};

export default function DriveElegir({
  onElegir,
  onCerrar,
  usando = false,
}: {
  onElegir: (archivo: ArchivoDriveElegido) => void;
  onCerrar: () => void;
  // Mientras la pantalla de carga baja el archivo, el cartel queda bloqueado.
  usando?: boolean;
}) {
  const [pila, setPila] = useState<Carpeta[]>([]);
  const [carpetas, setCarpetas] = useState<Carpeta[]>([]);
  const [archivos, setArchivos] = useState<ArchivoDriveElegido[]>([]);
  const [q, setQ] = useState("");
  const [buscado, setBuscado] = useState("");
  const [sel, setSel] = useState<ArchivoDriveElegido | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");
  const buscador = useRef<HTMLInputElement>(null);
  const cerrarRef = useRef(onCerrar);

  const cargar = useCallback(async (carpetaId?: string, modo: "raiz" | "entrar" | "atras" = "raiz") => {
    setCargando(true); setError(""); setBuscado(""); setSel(null);
    try {
      const url = carpetaId ? `/api/admin/drive/archivos?carpeta=${encodeURIComponent(carpetaId)}` : "/api/admin/drive/archivos";
      const r = await fetch(url);
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setError(j.error ?? "No se pudo leer Drive."); return; }
      setCarpetas(j.carpetas ?? []);
      setArchivos(j.archivos ?? []);
      if (j.carpeta) {
        const c = j.carpeta as Carpeta;
        if (modo === "entrar") setPila((p) => [...p, c]);
        else if (modo === "raiz") setPila([c]);
        // "atras": la pila ya se recortó al hacer clic en la miga.
      }
    } catch {
      setError("No se pudo conectar con Drive.");
    } finally { setCargando(false); }
  }, []);

  const buscar = useCallback(async (texto: string) => {
    const t = texto.trim();
    if (!t) return;
    setCargando(true); setError(""); setSel(null);
    try {
      const r = await fetch(`/api/admin/drive/archivos?q=${encodeURIComponent(t)}`);
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setError(j.error ?? "No se pudo buscar en Drive."); return; }
      setBuscado(t);
      setArchivos(j.archivos ?? []);
      setCarpetas([]);
    } catch {
      setError("No se pudo conectar con Drive.");
    } finally { setCargando(false); }
  }, []);

  useEffect(() => { void cargar(); }, [cargar]);
  useEffect(() => {
    buscador.current?.focus();
    const alTeclear = (e: KeyboardEvent) => { if (e.key === "Escape" && !usando) cerrarRef.current(); };
    window.addEventListener("keydown", alTeclear);
    return () => window.removeEventListener("keydown", alTeclear);
  }, [usando]);
  useEffect(() => { cerrarRef.current = onCerrar; }, [onCerrar]);

  function volverA(indice: number) {
    const destino = pila[indice];
    if (!destino) return;
    setPila((p) => p.slice(0, indice + 1));
    void cargar(destino.id, "atras");
  }

  const actual = pila[pila.length - 1];
  // «Mi unidad» es la raíz del Drive: siempre está en la miga para poder subir desde cualquier carpeta.
  const enRaiz = pila.length === 1 && pila[0].id === "root";
  const miga = pila.filter((c) => c.id !== "root");

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 sm:p-6" onClick={() => { if (!usando) onCerrar(); }}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="titulo-drive"
        className="flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-line bg-panel shadow-[0_18px_40px_-22px_rgba(0,0,0,0.45)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-line p-4">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-muted">Cargar documento</p>
            <h2 id="titulo-drive" className="mt-1 flex items-center gap-2 text-lg font-bold"><HardDrive size={20} /> Buscar en Drive</h2>
          </div>
          <button type="button" onClick={onCerrar} disabled={usando} aria-label="Cerrar"
            className="grid size-10 shrink-0 place-items-center rounded-xl border border-line bg-panel hover:bg-hover disabled:opacity-40 touch-manipulation">
            <X size={18} />
          </button>
        </div>

        <form
          className="flex gap-2 border-b border-line p-3"
          onSubmit={(e) => { e.preventDefault(); void buscar(q); }}
        >
          <input
            ref={buscador}
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar por nombre en Drive…"
            className="min-w-0 flex-1 rounded-xl border border-line bg-panel px-3 py-3 text-base"
          />
          <button type="submit" disabled={!q.trim() || cargando}
            className="flex items-center gap-1.5 rounded-xl border border-line px-4 py-3 text-sm font-semibold hover:bg-hover disabled:opacity-40 touch-manipulation">
            <Search size={18} /> Buscar
          </button>
        </form>

        {buscado ? (
          <div className="flex items-center justify-between gap-2 border-b border-line bg-hover px-4 py-2 text-xs">
            <span className="min-w-0 truncate">Resultados para «{buscado}»</span>
            <button type="button" onClick={() => { setQ(""); void cargar(actual?.id, "atras"); }}
              className="shrink-0 underline">Volver a la carpeta</button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-1 border-b border-line bg-hover px-4 py-2 text-xs">
            <span className="flex items-center gap-1">
              <button type="button" onClick={() => { setQ(""); void cargar("root", "raiz"); }}
                className={enRaiz ? "font-semibold" : "underline"}>
                Mi unidad
              </button>
            </span>
            {miga.map((c) => {
              const i = pila.findIndex((x) => x.id === c.id);
              return (
                <span key={c.id} className="flex items-center gap-1">
                  <ChevronRight size={12} className="text-muted" />
                  <button type="button" onClick={() => volverA(i)} className={i === pila.length - 1 ? "font-semibold" : "underline"}>
                    {c.name}
                  </button>
                </span>
              );
            })}
          </div>
        )}

        <div className="min-h-0 flex-1 overflow-y-auto">
          {cargando ? (
            <p className="flex items-center justify-center gap-2 px-4 py-10 text-sm text-muted"><Loader2 size={18} className="animate-spin" /> Leyendo Drive…</p>
          ) : error ? (
            <div className="px-4 py-8 text-center">
              <p className="text-sm font-semibold">{error}</p>
              <button type="button" onClick={() => void (buscado ? buscar(buscado) : cargar(actual?.id, "atras"))}
                className="mt-3 rounded-xl border border-line px-4 py-2 text-sm font-semibold hover:bg-hover">Reintentar</button>
            </div>
          ) : (
            <ul className="divide-y divide-line">
              {!buscado && carpetas.map((c) => (
                <li key={c.id}>
                  <button type="button" onClick={() => { setQ(""); void cargar(c.id, "entrar"); }}
                    className="flex min-h-12 w-full items-center gap-3 px-4 py-2 text-left hover:bg-hover touch-manipulation">
                    <Folder size={20} className="shrink-0 text-muted" />
                    <span className="min-w-0 flex-1 truncate text-sm font-medium">{c.name}</span>
                    <ChevronRight size={16} className="shrink-0 text-muted" />
                  </button>
                </li>
              ))}
              {archivos.map((a) => {
                const ok = soportado(a.mimeType);
                const elegido = sel?.id === a.id;
                return (
                  <li key={a.id}>
                    <button type="button" disabled={!ok} onClick={() => setSel(a)}
                      title={ok ? a.name : "Solo se pueden cargar PDF o imágenes"}
                      className={`flex min-h-12 w-full items-center gap-3 px-4 py-2 text-left touch-manipulation ${elegido ? "bg-hover" : "hover:bg-hover"} disabled:opacity-40 disabled:hover:bg-transparent`}>
                      {a.mimeType === "application/pdf"
                        ? <FileText size={20} className="shrink-0 text-muted" />
                        : <ImageIcon size={20} className="shrink-0 text-muted" />}
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{a.name}</span>
                        <span className="block text-xs text-muted">{tipoTexto(a.mimeType)} · {fecha(a.modifiedTime)}{tamano(a.size) ? ` · ${tamano(a.size)}` : ""}</span>
                      </span>
                      {a.ya_cargado && (
                        <span className="shrink-0 rounded-full border border-line px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted"
                          title={`Ya tiene el comprobante ${a.ya_cargado.id_comprobante} (${a.ya_cargado.estado}): al usarlo se abre ese`}>
                          Ya cargado
                        </span>
                      )}
                      {elegido && <span className="shrink-0 text-xs font-semibold">Elegido</span>}
                    </button>
                  </li>
                );
              })}
              {!cargando && !error && carpetas.length === 0 && archivos.length === 0 && (
                <li className="px-4 py-10 text-center text-sm text-muted">
                  {buscado ? "No hay archivos con ese nombre." : "Esta carpeta está vacía."}
                </li>
              )}
            </ul>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-line p-3">
          <p className="min-w-0 flex-1 truncate text-xs text-muted">
            {sel ? sel.name : "Elegí un PDF o una foto de la lista."}
          </p>
          <button type="button" onClick={onCerrar} disabled={usando}
            className="rounded-xl border border-line px-4 py-2 text-sm font-semibold hover:bg-hover disabled:opacity-40 touch-manipulation">
            Cancelar
          </button>
          <button type="button" disabled={!sel || usando} onClick={() => sel && onElegir(sel)}
            className="flex items-center gap-2 rounded-xl bg-neutral-900 px-4 py-2 text-sm font-semibold text-white hover:bg-neutral-800 disabled:opacity-40 dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-neutral-200 touch-manipulation">
            {usando && <Loader2 size={16} className="animate-spin" />}
            {usando ? "Trayendo…" : "Usar este archivo"}
          </button>
        </div>
      </div>
    </div>
  );
}
