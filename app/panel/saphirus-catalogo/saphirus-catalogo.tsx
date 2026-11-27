"use client";

import { useRef, useState } from "react";
import { Mic } from "lucide-react";
import { coincideCard, totalesPorProducto, type SaphirusCard } from "@/lib/saphirus-catalogo";
import styles from "./saphirus-catalogo.module.css";

type Producto = { id_producto: number; nombre: string; stock_actual: number; marca: string | null; codigo_ean: string | null; imagen_url: string | null };
type Draft = {
  id_producto: number; aroma: string; nombre: string; marca: string; ean: string; sku: string; imagen_url: string; cantidad: number; tamano: string;
};

function aDraft(t: SaphirusCard): Draft {
  return {
    id_producto: t.id_producto, aroma: t.aroma || "", nombre: t.nombre || "", marca: t.marca || "", ean: t.ean || "", sku: t.sku || "",
    imagen_url: t.imagen_url || "", cantidad: Number(t.cantidad) || 0, tamano: t.tamano || "Único",
  };
}

function fechaCorta(v: string): string {
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? v : d.toLocaleString("es-AR", { dateStyle: "short", timeStyle: "short" });
}

function Tarjeta({ tarjeta, onGuardar, onSubirImagen }: {
  tarjeta: SaphirusCard;
  onGuardar: (d: Draft) => Promise<void>;
  onSubirImagen: (archivo: File, id: number) => Promise<string>;
}) {
  const [d, setD] = useState<Draft>(() => aDraft(tarjeta));
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }));

  async function guardar() {
    setGuardando(true);
    setError("");
    try { await onGuardar(d); }
    catch (e) { setError(e instanceof Error ? e.message : "No se pudo guardar"); }
    finally { setGuardando(false); }
  }

  async function imagen(archivo?: File) {
    if (!archivo) return;
    setError("");
    try { set("imagen_url", await onSubirImagen(archivo, tarjeta.id)); }
    catch (e) { setError(e instanceof Error ? e.message : "No se pudo subir la imagen"); }
  }

  const dif = d.cantidad - Number(tarjeta.stock_actual || 0);
  return (
    <article className={styles.tarjeta}>
      <div className={styles.foto}>
        {d.imagen_url ? <img src={d.imagen_url} alt={d.aroma || d.nombre} loading="lazy" /> : <span>Sin foto</span>}
        <button type="button" className={styles.botonFoto} onClick={() => fileRef.current?.click()}>Cambiar foto</button>
        <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className={styles.oculto}
          onChange={(e) => { void imagen(e.target.files?.[0]); e.target.value = ""; }} />
      </div>
      <div className={styles.cuerpo}>
        <div className={styles.titulo}>{d.nombre || "Sin nombre"} <span>· {d.aroma || "Sin aroma"}</span></div>
        <div className={styles.sub}>{tarjeta.producto_nombre} · ID {tarjeta.id_producto}</div>
        <div className={styles.campos}>
          <label>Aroma<input value={d.aroma} onChange={(e) => set("aroma", e.target.value)} /></label>
          <label>Nombre<input value={d.nombre} onChange={(e) => set("nombre", e.target.value)} /></label>
          <label>Marca<input value={d.marca} onChange={(e) => set("marca", e.target.value)} /></label>
          <label>EAN<input value={d.ean} onChange={(e) => set("ean", e.target.value)} /></label>
          <label>SKU<input value={d.sku} onChange={(e) => set("sku", e.target.value)} /></label>
          <label className={styles.ancho}>URL imagen<input value={d.imagen_url} onChange={(e) => set("imagen_url", e.target.value)} placeholder="https://…" /></label>
        </div>
        <div className={styles.conteo}>
          <button type="button" disabled={d.cantidad <= 0} onClick={() => set("cantidad", Math.max(0, d.cantidad - 1))} aria-label="Restar uno">−</button>
          <input type="number" min="0" step="0.001" value={d.cantidad} onChange={(e) => set("cantidad", Math.max(0, Number(e.target.value) || 0))} aria-label={`Cantidad de ${d.aroma}`} />
          <button type="button" onClick={() => set("cantidad", d.cantidad + 1)} aria-label="Sumar uno">+</button>
          <span>Sistema: {tarjeta.stock_actual?.toLocaleString("es-AR") ?? "—"} · dif. {dif > 0 ? "+" : ""}{dif.toLocaleString("es-AR")}</span>
        </div>
        {error && <p className={styles.error}>{error}</p>}
        <div className={styles.pie}>
          <span>{tarjeta.usuario_actualizacion || "—"} · {fechaCorta(tarjeta.fecha_actualizacion)}</span>
          <button type="button" disabled={guardando} onClick={guardar}>{guardando ? "Guardando…" : "Guardar tarjeta"}</button>
        </div>
      </div>
    </article>
  );
}

export default function SaphirusCatalogo({ admin, tarjetasIniciales, productos, error }: {
  admin: boolean; tarjetasIniciales: SaphirusCard[]; productos: Producto[]; error: string | null;
}) {
  const [tarjetas, setTarjetas] = useState(tarjetasIniciales);
  const [busqueda, setBusqueda] = useState("");
  const [aviso, setAviso] = useState("");
  const [grabando, setGrabando] = useState(false);
  const [procesando, setProcesando] = useState(false);
  const [leyendo, setLeyendo] = useState(false);
  const [creando, setCreando] = useState(false);
  const [nueva, setNueva] = useState<Draft>({ id_producto: 0, aroma: "", nombre: "", marca: "", ean: "", sku: "", imagen_url: "", cantidad: 0, tamano: "Único" });
  const rec = useRef<MediaRecorder | null>(null);
  const trozos = useRef<Blob[]>([]);
  const apretado = useRef(false);
  const imgRef = useRef<HTMLInputElement>(null);

  const totales = totalesPorProducto(tarjetas);
  const visibles = tarjetas.filter((t) => coincideCard(t, busqueda));

  async function guardarTarjeta(d: Draft, id: number) {
    const res = await fetch("/api/saphirus-catalogo", {
      method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...d, id }),
    });
    const j = await res.json() as { ok?: boolean; tarjeta?: SaphirusCard; error?: string };
    if (!res.ok || !j.ok || !j.tarjeta) throw new Error(j.error || "No se pudo guardar");
    setTarjetas((xs) => xs.map((t) => t.id === id ? { ...t, ...j.tarjeta, producto_nombre: t.producto_nombre, stock_actual: t.stock_actual } : t));
    setAviso(`Tarjeta ${id} guardada por ${j.tarjeta.usuario_actualizacion}.`);
  }

  async function subirImagen(archivo: File, id: number): Promise<string> {
    const fd = new FormData();
    fd.append("archivo", archivo);
    fd.append("id", String(id));
    const res = await fetch("/api/saphirus-catalogo/imagen", { method: "POST", body: fd });
    const j = await res.json() as { ok?: boolean; url?: string; error?: string };
    if (!res.ok || !j.ok || !j.url) throw new Error(j.error || "No se pudo subir");
    return j.url;
  }

  async function transcribir(blob: Blob) {
    setProcesando(true);
    try {
      const fd = new FormData();
      fd.append("audio", blob, "busqueda.webm");
      const res = await fetch("/api/asistente/transcribir", { method: "POST", body: fd });
      const j = await res.json() as { texto?: string; error?: string };
      if (!res.ok) throw new Error(j.error || "No se pudo transcribir");
      setBusqueda(j.texto || "");
      setAviso(`Búsqueda por voz: “${j.texto}”`);
    } catch (e) { setAviso(e instanceof Error ? e.message : "No se pudo transcribir"); }
    finally { setProcesando(false); }
  }

  async function empezarVoz() {
    if (apretado.current || procesando) return;
    apretado.current = true;
    setAviso("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!apretado.current) { stream.getTracks().forEach((t) => t.stop()); return; }
      const r = new MediaRecorder(stream);
      trozos.current = [];
      r.ondataavailable = (ev) => { if (ev.data.size) trozos.current.push(ev.data); };
      r.onstop = () => { stream.getTracks().forEach((t) => t.stop()); void transcribir(new Blob(trozos.current, { type: r.mimeType || "audio/webm" })); };
      rec.current = r;
      r.start();
      setGrabando(true);
    } catch { apretado.current = false; setAviso("No hay permiso para usar el micrófono."); }
  }

  function soltarVoz() {
    apretado.current = false;
    const r = rec.current;
    rec.current = null;
    if (r && r.state !== "inactive") r.stop();
    setGrabando(false);
  }

  async function buscarImagen(archivo?: File) {
    if (!archivo) return;
    setLeyendo(true);
    setAviso("");
    try {
      const fd = new FormData();
      fd.append("archivo", archivo);
      const res = await fetch("/api/saphirus-catalogo/buscar-imagen", { method: "POST", body: fd });
      const j = await res.json() as { ok?: boolean; texto?: string; producto?: string | null; aroma?: string | null; marca?: string | null; ean?: string | null; sku?: string | null; error?: string };
      if (!res.ok || !j.ok) throw new Error(j.error || "No se pudo leer la imagen");
      const texto = j.texto || "";
      setBusqueda(texto);
      const upFd = new FormData();
      upFd.append("archivo", archivo);
      const up = await fetch("/api/saphirus-catalogo/imagen", { method: "POST", body: upFd });
      const upJ = await up.json() as { url?: string };
      const hayCoincidencia = tarjetas.some((t) => coincideCard(t, texto));
      if (!hayCoincidencia) {
        setNueva({
          id_producto: 0, aroma: j.aroma || "", nombre: j.producto || "", marca: j.marca || "", ean: j.ean || "", sku: j.sku || "",
          imagen_url: upJ.url || "", cantidad: 0, tamano: "Único",
        });
        setCreando(true);
        setAviso("No hay coincidencias. Datos leídos de la imagen: revisá y elegí el producto genérico para crear la tarjeta.");
      } else {
        setAviso(`Imagen leída: “${texto}”. Coincide con tarjetas existentes.`);
      }
    } catch (e) { setAviso(e instanceof Error ? e.message : "No se pudo leer la imagen"); }
    finally { setLeyendo(false); }
  }

  async function crearTarjeta() {
    const res = await fetch("/api/saphirus-catalogo", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(nueva),
    });
    const j = await res.json() as { ok?: boolean; tarjeta?: SaphirusCard; error?: string };
    if (!res.ok || !j.ok || !j.tarjeta) { setAviso(j.error || "No se pudo crear la tarjeta"); return; }
    const p = productos.find((x) => x.id_producto === nueva.id_producto);
    setTarjetas((xs) => [...xs, { ...j.tarjeta!, producto_nombre: p?.nombre, stock_actual: Number(p?.stock_actual || 0) }].sort((a, b) => a.nombre.localeCompare(b.nombre)));
    setCreando(false);
    setAviso("Tarjeta creada.");
  }

  return (
    <div className={styles.root}>
      <div className={styles.encabezado}>
        <div>
          <h1 className={styles.titulo}>Catálogo Stock</h1>
          <p className={styles.sub}>Una tarjeta por aroma. La suma de cantidades se usa como stock del producto genérico; solo el administrador lo reemplaza.</p>
        </div>
        <a className={styles.botonPrimario} href="/panel/saphirus-stock">Ir a carga / aprobación</a>
      </div>

      {error && <div className={styles.bloque}>Falta aplicar la migración `20261127_saphirus_catalogo.sql` en Supabase. {error}</div>}
      {aviso && <div className={styles.aviso}>{aviso}</div>}

      <section className={styles.panel}>
        <h2 className={styles.h2}>Buscar</h2>
        <div className={styles.buscar}>
          <input type="search" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Nombre, aroma, EAN, SKU o marca…" />
          <button type="button" className={styles.mic} disabled={procesando}
            onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); void empezarVoz(); }}
            onPointerUp={soltarVoz} onPointerCancel={soltarVoz} aria-label="Buscar por voz"><Mic size={22} /></button>
          <button type="button" onClick={() => imgRef.current?.click()} disabled={leyendo}>{leyendo ? "Leyendo…" : "Buscar por imagen"}</button>
          <input ref={imgRef} type="file" accept="image/jpeg,image/png,image/webp" className={styles.oculto}
            onChange={(e) => { void buscarImagen(e.target.files?.[0]); e.target.value = ""; }} />
          <button type="button" onClick={() => {
            setNueva({ id_producto: 0, aroma: "", nombre: "", marca: "", ean: "", sku: "", imagen_url: "", cantidad: 0, tamano: "Único" });
            setCreando(true);
          }}>+ Nueva tarjeta</button>
        </div>
        <p className={styles.mini}>{grabando ? "Grabando… soltá para buscar" : procesando ? "Transcribiendo…" : `${visibles.length} de ${tarjetas.length} tarjetas visibles`}</p>
      </section>

      <section className={styles.panel}>
        <h2 className={styles.h2}>Suma por producto genérico</h2>
        <div className={styles.totales}>
          {totales.slice(0, 30).map((t) => (
            <div key={t.id_producto} className={styles.total}>
              <b>{t.nombre}</b>
              <span>Sistema: {t.actual.toLocaleString("es-AR")}</span>
              <span>Suma: {t.suma.toLocaleString("es-AR")}</span>
              <span className={styles[t.diferencia >= 0 ? "dife" : "difeNeg"]}>Dif. {t.diferencia > 0 ? "+" : ""}{t.diferencia.toLocaleString("es-AR")}</span>
            </div>
          ))}
        </div>
      </section>

      <section className={styles.tarjetas}>
        {visibles.map((t) => (
          <Tarjeta key={`${t.id}-${t.fecha_actualizacion}`} tarjeta={t}
            onGuardar={(d) => guardarTarjeta(d, t.id)} onSubirImagen={subirImagen} />
        ))}
      </section>

      {creando && (
        <div className={styles.modal} role="dialog" aria-modal="true" aria-label="Nueva tarjeta">
          <div className={styles.modalBox}>
            <h2 className={styles.h2}>Crear tarjeta</h2>
            <label>Producto genérico
              <select value={nueva.id_producto} onChange={(e) => setNueva({ ...nueva, id_producto: Number(e.target.value) })}>
                <option value={0}>Elegí el producto…</option>
                {productos.map((p) => <option key={p.id_producto} value={p.id_producto}>{p.nombre}</option>)}
              </select>
            </label>
            <div className={styles.campos}>
              <label>Aroma<input value={nueva.aroma} onChange={(e) => setNueva({ ...nueva, aroma: e.target.value })} /></label>
              <label>Nombre<input value={nueva.nombre} onChange={(e) => setNueva({ ...nueva, nombre: e.target.value })} /></label>
              <label>Marca<input value={nueva.marca} onChange={(e) => setNueva({ ...nueva, marca: e.target.value })} /></label>
              <label>EAN<input value={nueva.ean} onChange={(e) => setNueva({ ...nueva, ean: e.target.value })} /></label>
              <label>SKU<input value={nueva.sku} onChange={(e) => setNueva({ ...nueva, sku: e.target.value })} /></label>
              <label>Cantidad<input type="number" min="0" value={nueva.cantidad} onChange={(e) => setNueva({ ...nueva, cantidad: Math.max(0, Number(e.target.value) || 0) })} /></label>
              <label className={styles.ancho}>URL imagen<input value={nueva.imagen_url} onChange={(e) => setNueva({ ...nueva, imagen_url: e.target.value })} /></label>
            </div>
            <div className={styles.pie}>
              <button type="button" onClick={() => setCreando(false)}>Cancelar</button>
              <button type="button" className={styles.botonPrimario} disabled={!nueva.id_producto || !nueva.aroma || !nueva.nombre} onClick={crearTarjeta}>Crear</button>
            </div>
          </div>
        </div>
      )}
      {!admin && <p className={styles.mini}>Rol: vendedor. Podés editar el catálogo; la aprobación del stock la hace el administrador.</p>}
    </div>
  );
}
