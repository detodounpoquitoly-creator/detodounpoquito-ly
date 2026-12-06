"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { normalizarFrase, tablaAsistente, TIPOS_ACCION, type ComandoAsistente, type EstadoComando } from "@/lib/asistente";
import Dictado from "./dictado";

const BUCKET = "asistente-entrenamiento";
const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
type Propuesta = { frase: string; accion: string; accion_tipo: string | null; parametros: Record<string, unknown> };

const ETIQUETA: Record<EstadoComando, string> = { pendiente: "Pendiente", aprobado: "Aprobado", rechazado: "Rechazado" };
const COLOR: Record<EstadoComando, string> = {
  pendiente: "bg-neutral-100 text-neutral-800 dark:bg-neutral-900/30 dark:text-neutral-300",
  aprobado: "bg-neutral-100 text-neutral-700 dark:bg-neutral-900/30 dark:text-neutral-400",
  rechazado: "bg-neutral-100 text-neutral-700 dark:bg-neutral-900/30 dark:text-neutral-400",
};

// Entrenamiento: frases que el asistente escuchó. El administrador las aprueba, rechaza o agrega a mano.
export default function Entrenamiento() {
  const [comandos, setComandos] = useState<ComandoAsistente[]>([]);
  const [filtro, setFiltro] = useState<EstadoComando | "todos">("pendiente");
  const [texto, setTexto] = useState("");
  const [imagen, setImagen] = useState<File | null>(null);
  const [propuesta, setPropuesta] = useState<Propuesta | null>(null);
  const [params, setParams] = useState("");
  const [trabajando, setTrabajando] = useState(false);
  const [msg, setMsg] = useState("");
  const [cargando, setCargando] = useState(true);

  // Lectura de la memoria; las actualizaciones de estado ocurren después del await.
  const leer = useCallback(() => {
    const sb = supabaseBrowser();
    return tablaAsistente(sb, "asistente_comandos")
      .select("id,frase,frase_norm,accion,estado,created_at,imagen_path")
      .order("created_at", { ascending: false })
      .limit(500)
      .then((r) => r) as unknown as Promise<{ data: ComandoAsistente[] | null; error: { message: string } | null }>;
  }, []);

  const aplicarLectura = useCallback((r: { data: ComandoAsistente[] | null; error: { message: string } | null }) => {
    if (r.error) setMsg("No se pudo leer la memoria del asistente. Falta crear la tabla (migración pendiente).");
    setComandos(r.data ?? []);
    setCargando(false);
  }, []);

  useEffect(() => {
    let vivo = true;
    leer().then((r) => { if (vivo) aplicarLectura(r); });
    return () => { vivo = false; };
  }, [leer, aplicarLectura]);

  const cargar = useCallback(async () => {
    setCargando(true);
    aplicarLectura(await leer());
  }, [leer, aplicarLectura]);

  async function cambiarEstado(c: ComandoAsistente, estado: EstadoComando) {
    const sb = supabaseBrowser();
    const { data: u } = await sb.auth.getUser();
    const { error } = await tablaAsistente(sb, "asistente_comandos")
      .update({ estado, aprobado_por: u.user?.id ?? null, aprobado_at: new Date().toISOString() })
      .eq("id", c.id)
      .then((r) => r) as unknown as { error: { message: string } | null };
    setMsg(error ? `No se pudo cambiar el estado: ${error.message}` : `"${c.frase}": ${ETIQUETA[estado].toLowerCase()}.`);
    if (!error) await cargar();
  }

  function elegirImagen(f: File | null | undefined) {
    if (!f) return;
    if (!EXT[f.type]) { setMsg("La imagen tiene que ser JPG, PNG o WebP."); return; }
    if (f.size > 4 * 1024 * 1024) { setMsg("La imagen pesa más de 4 MB."); return; }
    setMsg("");
    setImagen(f);
  }

  // 1. La IA arma una propuesta (frase, acción, parámetros) a partir de lo escrito, dictado o fotografiado.
  async function interpretar() {
    if (!texto.trim() && !imagen) return;
    setTrabajando(true);
    setMsg("");
    const fd = new FormData();
    fd.append("texto", texto);
    if (imagen) fd.append("imagen", imagen);
    try {
      const r = await fetch("/api/asistente/entrenar", { method: "POST", body: fd });
      const j = await r.json();
      if (!r.ok) setMsg(j.error ?? "No se pudo interpretar.");
      else {
        setPropuesta(j.propuesta as Propuesta);
        setParams(JSON.stringify(j.propuesta.parametros ?? {}, null, 2));
      }
    } catch {
      setMsg("Sin conexión con el servidor.");
    } finally {
      setTrabajando(false);
    }
  }

  // 2. El administrador revisa la propuesta y la confirma: se sube la imagen (si hay) y se guarda como aprobado.
  async function guardar() {
    if (!propuesta?.frase.trim()) return;
    let parametros: Record<string, unknown>;
    try {
      parametros = params.trim() ? JSON.parse(params) : {};
      if (typeof parametros !== "object" || parametros === null || Array.isArray(parametros)) throw new Error();
    } catch {
      setMsg("Los datos avanzados no están bien escritos. Corregilos o dejalos vacíos.");
      return;
    }
    setTrabajando(true);
    const sb = supabaseBrowser();
    let imagen_path: string | null = null;
    if (imagen) {
      imagen_path = `${crypto.randomUUID()}.${EXT[imagen.type]}`;
      const { error: errImg } = await sb.storage.from(BUCKET).upload(imagen_path, imagen, { contentType: imagen.type });
      if (errImg) { setMsg(`No se pudo subir la imagen: ${errImg.message}`); setTrabajando(false); return; }
    }
    const f = propuesta.frase.trim();
    const fila: Record<string, unknown> = { frase: f, frase_norm: normalizarFrase(f), accion: propuesta.accion.trim() || null, accion_tipo: propuesta.accion_tipo || null, parametros, estado: "aprobado", aprobado_at: new Date().toISOString() };
    if (imagen_path) fila.imagen_path = imagen_path;
    const { error } = await tablaAsistente(sb, "asistente_comandos").upsert(fila, { onConflict: "frase_norm", ignoreDuplicates: false });
    setTrabajando(false);
    if (error) setMsg(`No se pudo guardar: ${error.message}`);
    else {
      setMsg(`Comando "${f}" guardado como aprobado.`);
      setTexto(""); setImagen(null); setPropuesta(null); setParams("");
      await cargar();
    }
  }

  async function verImagen(path: string) {
    const { data, error } = await supabaseBrowser().storage.from(BUCKET).createSignedUrl(path, 300);
    if (error || !data) setMsg("No se pudo abrir la imagen.");
    else window.open(data.signedUrl, "_blank", "noopener");
  }

  const visibles = comandos.filter((c) => filtro === "todos" || c.estado === filtro);
  const input = "rounded-lg border border-line bg-panel px-3 py-2 text-sm";

  return (
    <div className="max-w-4xl space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold">Entrenamiento del asistente</h1>
        <Link href="/panel/asistente" className="text-sm text-muted underline">Volver al asistente</Link>
      </div>
      <p className="text-sm text-muted">
        Enseñale al asistente escribiendo, dictando o subiendo una imagen. Abajo caen las frases que no reconoce: aprobá las que querés que entienda y rechazá las que no.
      </p>

      <div className="space-y-3 rounded-lg border border-line bg-panel p-3">
        <label className="text-sm font-semibold" htmlFor="entr-texto">Contale al asistente qué tiene que aprender</label>
        <textarea
          id="entr-texto"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          onPaste={(e) => { const f = Array.from(e.clipboardData.files).find((x) => x.type.startsWith("image/")); if (f) { e.preventDefault(); elegirImagen(f); } }}
          placeholder="Escribilo como lo dirías vos. Ej: cuando diga 'abrí una bolsa de canario', descontá una bolsa de canario del stock"
          rows={3}
          className={`${input} w-full`}
        />
        <div className="flex flex-wrap items-center gap-2">
          <Dictado onTexto={(t) => setTexto((v) => (v.trim() ? `${v.trim()} ${t}` : t))} onError={setMsg} />
          <label className="cursor-pointer rounded-lg border border-line px-3 py-2 text-sm font-semibold hover:bg-hover">
            Subir imagen
            <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => { elegirImagen(e.target.files?.[0]); e.target.value = ""; }} />
          </label>
          <label className="cursor-pointer rounded-lg border border-line px-3 py-2 text-sm font-semibold hover:bg-hover">
            Sacar foto
            <input type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { elegirImagen(e.target.files?.[0]); e.target.value = ""; }} />
          </label>
          {imagen && <span className="text-sm text-muted">{imagen.name} <button type="button" onClick={() => setImagen(null)} className="underline">quitar</button></span>}
          <button type="button" onClick={interpretar} disabled={trabajando || (!texto.trim() && !imagen)} className="ml-auto rounded-lg border border-accent bg-accent/10 px-3 py-2 text-sm font-semibold text-accent hover:bg-accent/20 disabled:opacity-50">
            {trabajando && !propuesta ? "Interpretando…" : "Interpretar"}
          </button>
        </div>
        <p className="text-xs text-muted">También podés pegar una imagen con Ctrl+V dentro del cuadro.</p>

        {propuesta && (
          <div className="space-y-2 rounded-lg border border-accent/40 p-3">
            <p className="text-sm font-semibold">Esto es lo que entendí. Revisalo y confirmalo:</p>
            <label className="block text-xs text-muted">Cuando digas
              <input value={propuesta.frase} onChange={(e) => setPropuesta({ ...propuesta, frase: e.target.value })} className={`${input} mt-1 w-full text-fg`} />
            </label>
            <label className="block text-xs text-muted">El asistente tiene que
              <textarea value={propuesta.accion} onChange={(e) => setPropuesta({ ...propuesta, accion: e.target.value })} rows={2} className={`${input} mt-1 w-full text-fg`} />
            </label>
            <label className="block text-xs text-muted">Tipo de acción
              <select value={propuesta.accion_tipo ?? ""} onChange={(e) => setPropuesta({ ...propuesta, accion_tipo: e.target.value || null })} className={`${input} mt-1 w-full text-fg`}>
                <option value="">Sin tipo de acción</option>
                {TIPOS_ACCION.map((t) => <option key={t.k} value={t.k}>{t.label}</option>)}
              </select>
            </label>
            <details className="text-xs text-muted">
              <summary className="cursor-pointer">Datos avanzados</summary>
              <textarea value={params} onChange={(e) => setParams(e.target.value)} rows={3} className={`${input} mt-1 w-full font-mono text-fg`} />
            </details>
            <div className="flex gap-2">
              <button type="button" onClick={guardar} disabled={trabajando || !propuesta.frase.trim()} className="rounded-lg border border-accent bg-accent/10 px-3 py-2 text-sm font-semibold text-accent hover:bg-accent/20 disabled:opacity-50">
                {trabajando ? "Guardando…" : "Confirmar y guardar"}
              </button>
              <button type="button" onClick={() => setPropuesta(null)} className="rounded-lg border border-line px-3 py-2 text-sm hover:bg-hover">Descartar</button>
            </div>
          </div>
        )}
      </div>

      <div className="flex gap-2 text-sm">
        {(["pendiente", "aprobado", "rechazado", "todos"] as const).map((k) => (
          <button key={k} onClick={() => setFiltro(k)} className={`rounded-lg border px-3 py-1.5 ${filtro === k ? "border-accent bg-accent/10 font-semibold" : "border-line hover:bg-hover"}`}>
            {k === "todos" ? "Todos" : ETIQUETA[k]} {k !== "todos" && <span className="text-muted">({comandos.filter((c) => c.estado === k).length})</span>}
          </button>
        ))}
      </div>

      {msg && <p className="text-sm">{msg}</p>}

      {cargando ? <p className="text-sm text-muted">Cargando…</p> : visibles.length === 0 ? (
        <p className="text-sm text-muted">No hay comandos en este estado.</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-line">
          <table className="w-full text-sm">
            <thead className="bg-hover/40 text-left text-xs uppercase text-muted">
              <tr><th className="p-2">Frase</th><th className="p-2">Acción</th><th className="p-2">Estado</th><th className="p-2">Creado</th><th className="p-2 text-right">Acciones</th></tr>
            </thead>
            <tbody>
              {visibles.map((c) => (
                <tr key={c.id} className="border-t border-line">
                  <td className="p-2">{c.frase}</td>
                  <td className="p-2 text-muted">{c.accion ?? "—"}{c.imagen_path && <> <button onClick={() => verImagen(c.imagen_path!)} className="underline">ver imagen</button></>}</td>
                  <td className="p-2"><span className={`rounded px-2 py-0.5 text-xs font-semibold ${COLOR[c.estado]}`}>{ETIQUETA[c.estado]}</span></td>
                  <td className="p-2 text-muted">{new Date(c.created_at).toLocaleString("es-AR")}</td>
                  <td className="p-2 text-right">
                    <div className="flex justify-end gap-2">
                      {c.estado !== "aprobado" && <button onClick={() => cambiarEstado(c, "aprobado")} className="rounded border border-line px-2 py-1 hover:bg-hover">Aprobar</button>}
                      {c.estado !== "rechazado" && <button onClick={() => cambiarEstado(c, "rechazado")} className="rounded border border-line px-2 py-1 hover:bg-hover">Rechazar</button>}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
