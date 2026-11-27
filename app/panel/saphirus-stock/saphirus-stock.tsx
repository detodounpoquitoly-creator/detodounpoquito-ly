"use client";

import { useCallback, useState } from "react";
import { csvPlantillaSaphirus, leerSaphirus, numeroSaphirus, resumenSaphirus, type DetalleSaphirus, type ImportacionSaphirus, type LecturaSaphirus, type ResumenSaphirus } from "@/lib/saphirus-stock";
import styles from "./saphirus-stock.module.css";

type ProductoPlantilla = { id_producto: number; nombre: string; marca: string | null; categoria: string; stock_actual: number };
type ImportacionItem = ImportacionSaphirus;
type ImportacionDetalle = ImportacionItem & {
  detalle: DetalleSaphirus[];
  aprobacion?: { por: string; fecha: string; aplicados: number; errores: string[]; nota?: string };
  rechazo?: { por: string; fecha: string; nota: string };
};
type Aviso = { texto: string; error: boolean } | null;

const ESTADOS: Record<ImportacionItem["estado"], string> = {
  PENDIENTE: "Pendiente",
  APROBANDO: "Procesando",
  APROBADO: "Aprobada",
  PARCIAL: "Parcial",
  RECHAZADO: "Rechazada",
};

function fechaCorta(v: string): string {
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? v : d.toLocaleString("es-AR", { dateStyle: "short", timeStyle: "short" });
}

function bajar(nombre: string, contenido: string, tipo: string) {
  const blob = new Blob([contenido], { type: tipo });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nombre;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function Resumen({ resumen }: { resumen: ResumenSaphirus }) {
  return (
    <div className={styles.filaResumen}>
      <div className={styles.dato}><b>{resumen.validas}</b><span>Productos</span></div>
      <div className={styles.dato}><b>{resumen.unidades.toLocaleString("es-AR")}</b><span>Unidades</span></div>
      <div className={styles.dato}><b>{resumen.invalidas}</b><span>Con aviso</span></div>
    </div>
  );
}

function claveFila(f: DetalleSaphirus, i: number): string {
  return f.id_producto ? `id:${f.id_producto}` : `fila:${i}`;
}

function coincide(f: DetalleSaphirus, q: string): boolean {
  const term = q.trim().toLowerCase();
  if (!term) return true;
  return [f.nombre_producto, f.producto, f.marca, f.familia, f.tamaño, f.id_producto]
    .join(" ").toLowerCase().includes(term);
}

function TarjetaStock({ f, editable, onCantidad }: { f: DetalleSaphirus; editable: boolean; onCantidad?: (n: number) => void }) {
  const actual = Number(f.stock_actual || 0);
  const dif = f.cantidad - actual;
  return (
    <div className={styles.tarjeta}>
      <div className={styles.foto}>
        {f.imagen_url ? <img src={f.imagen_url} alt="" loading="lazy" /> : <span>Sin imagen</span>}
      </div>
      <div className={styles.info}>
        <strong title={f.nombre_producto || f.producto}>{f.nombre_producto || f.producto || "—"}</strong>
        <span>{f.marca || "—"} · {f.familia || "—"} · {f.tamaño}</span>
        <span>ID {f.id_producto || "sin vincular"}</span>
        <span>Sistema: <b>{f.stock_actual?.toLocaleString("es-AR") ?? "—"}</b></span>
        {editable ? (
          <div className={styles.contador}>
            <button type="button" className={styles.btnConteo} disabled={!f.id_producto || f.cantidad <= 0} onClick={() => onCantidad?.(Math.max(0, f.cantidad - 1))} aria-label="Restar uno">−</button>
            <input
              className={styles.inputConteo}
              inputMode="decimal"
              value={String(f.cantidad)}
              disabled={!f.id_producto}
              onChange={(e) => onCantidad?.(numeroSaphirus(e.target.value))}
              aria-label={`Cantidad de ${f.nombre_producto || f.producto}`}
            />
            <button type="button" className={styles.btnConteo} disabled={!f.id_producto} onClick={() => onCantidad?.(f.cantidad + 1)} aria-label="Sumar uno">+</button>
          </div>
        ) : (
          <span>Nuevo: <b>{f.cantidad.toLocaleString("es-AR")}</b>{f.stock_actual != null ? ` · diferencia ${dif > 0 ? "+" : ""}${dif.toLocaleString("es-AR")}` : ""}</span>
        )}
        <span className={`${styles.estado} ${f.valida ? styles.estadoAprobado : styles.estadoPendiente}`}>{f.valida ? "Listo" : f.motivo}</span>
      </div>
    </div>
  );
}

export default function SaphirusStock({ admin, nombre, plantilla, importacionesIniciales }: { admin: boolean; nombre: string; plantilla: ProductoPlantilla[]; importacionesIniciales: ImportacionItem[] }) {
  const [archivo, setArchivo] = useState("");
  const [contenido, setContenido] = useState("");
  const [preview, setPreview] = useState<LecturaSaphirus | null>(null);
  const [enviadaId, setEnviadaId] = useState<number | null>(null);
  const [busqueda, setBusqueda] = useState("");
  const [importaciones, setImportaciones] = useState<ImportacionItem[]>(importacionesIniciales);
  const [seleccionada, setSeleccionada] = useState<ImportacionDetalle | null>(null);
  const [nota, setNota] = useState("");
  const [cargando, setCargando] = useState(false);
  const [aviso, setAviso] = useState<Aviso>(null);

  const cargarLista = useCallback(async () => {
    try {
      const res = await fetch("/api/saphirus-stock", { cache: "no-store" });
      const data = await res.json() as { ok?: boolean; importaciones?: ImportacionItem[]; error?: string };
      if (!res.ok || !data.ok) throw new Error(data.error || "No se pudieron cargar las importaciones");
      setImportaciones(data.importaciones || []);
    } catch (e) {
      setAviso({ texto: e instanceof Error ? e.message : "Error al cargar importaciones", error: true });
    }
  }, []);

  async function elegirArchivo(file?: File) {
    if (!file) return;
    setAviso(null);
    setBusqueda("");
    let texto = "";
    try {
      if (file.size > 2_000_000) throw new Error("El archivo supera 2 MB");
      texto = await file.text();
      const lectura = leerSaphirus(texto);
      setArchivo(file.name);
      setContenido(texto);
      setPreview(lectura);
      setEnviadaId(null);
    } catch (e) {
      setArchivo("");
      setContenido("");
      setPreview(null);
      setAviso({ texto: e instanceof Error ? e.message : "No se pudo leer el archivo", error: true });
      return;
    }
    try {
      const res = await fetch("/api/saphirus-stock/previsualizar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contenido: texto }),
      });
      const data = await res.json() as { ok?: boolean; detalle?: DetalleSaphirus[]; resumen?: ResumenSaphirus; error?: string };
      if (!res.ok || !data.ok || !data.detalle || !data.resumen) throw new Error(data.error || "No se pudieron consultar los productos");
      setPreview({ detalle: data.detalle, resumen: data.resumen });
    } catch (e) {
      setAviso({ texto: `Vista previa local. ${e instanceof Error ? e.message : "No se pudieron consultar imágenes y stock actual."}`, error: false });
    }
  }

  function ajustarCantidad(indice: number, cantidad: number) {
    if (enviadaId) return;
    setPreview((prev) => {
      if (!prev) return prev;
      const detalle = prev.detalle.map((f, i) => {
        if (i !== indice) return f;
        const n = Math.max(0, Math.min(1_000_000, numeroSaphirus(cantidad)));
        const valida = !!f.id_producto && Number.isFinite(n) && n >= 0 && n <= 1_000_000;
        return { ...f, cantidad: n, valida, motivo: valida ? undefined : (!f.id_producto ? "Falta el ID del producto genérico" : "Cantidad inválida") };
      });
      return { detalle, resumen: resumenSaphirus(detalle) };
    });
  }

  async function subir() {
    if (!contenido || !preview) return;
    setCargando(true);
    setAviso(null);
    try {
      const res = await fetch("/api/saphirus-stock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ archivo, contenido, detalle: preview?.detalle || [] }),
      });
      const data = await res.json() as { ok?: boolean; id?: number; detalle?: DetalleSaphirus[]; resumen?: ResumenSaphirus; error?: string };
      if (!res.ok || !data.ok) throw new Error(data.error || "No se pudo subir el catálogo");
      setAviso({ texto: `Catálogo #${data.id} enviado. Quedó pendiente de aprobación del administrador.`, error: false });
      if (data.detalle && data.resumen) setPreview({ detalle: data.detalle, resumen: data.resumen });
      setEnviadaId(data.id || null);
      await cargarLista();
    } catch (e) {
      setAviso({ texto: e instanceof Error ? e.message : "No se pudo subir el catálogo", error: true });
    } finally {
      setCargando(false);
    }
  }

  async function verDetalle(id: number) {
    setCargando(true);
    setAviso(null);
    setNota("");
    setBusqueda("");
    try {
      const res = await fetch(`/api/saphirus-stock?id=${id}`, { cache: "no-store" });
      const data = await res.json() as { ok?: boolean; importacion?: ImportacionDetalle; error?: string };
      if (!res.ok || !data.ok || !data.importacion) throw new Error(data.error || "No se pudo abrir la importación");
      setSeleccionada(data.importacion);
    } catch (e) {
      setAviso({ texto: e instanceof Error ? e.message : "No se pudo abrir la importación", error: true });
    } finally {
      setCargando(false);
    }
  }

  async function aprobar() {
    if (!seleccionada || seleccionada.estado !== "PENDIENTE") return;
    if (!window.confirm(`¿Aprobar y reemplazar el stock de ${seleccionada.resumen.validas} productos genéricos?`)) return;
    setCargando(true);
    setAviso(null);
    try {
      const res = await fetch(`/api/admin/saphirus-stock/${seleccionada.id}/aprobar`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nota }),
      });
      const data = await res.json() as { ok?: boolean; aplicados?: unknown[]; errores?: string[]; error?: string };
      if (!res.ok || !data.ok) throw new Error(data.error || (data.errores?.join("; ") || "La aprobación terminó con avisos"));
      setAviso({ texto: `Stock reemplazado en ${data.aplicados?.length || 0} productos.`, error: false });
      setSeleccionada(null);
      await cargarLista();
    } catch (e) {
      setAviso({ texto: e instanceof Error ? e.message : "No se pudo aprobar", error: true });
      await cargarLista();
    } finally {
      setCargando(false);
    }
  }

  async function rechazar() {
    if (!seleccionada || seleccionada.estado !== "PENDIENTE") return;
    const motivo = window.prompt("Motivo del rechazo", nota || "Revisar el catálogo antes de aprobar");
    if (motivo === null) return;
    setCargando(true);
    setAviso(null);
    try {
      const res = await fetch(`/api/admin/saphirus-stock/${seleccionada.id}/rechazar`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nota: motivo }),
      });
      const data = await res.json() as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) throw new Error(data.error || "No se pudo rechazar");
      setAviso({ texto: "Importación rechazada. No se modificó stock.", error: false });
      setSeleccionada(null);
      await cargarLista();
    } catch (e) {
      setAviso({ texto: e instanceof Error ? e.message : "No se pudo rechazar", error: true });
    } finally {
      setCargando(false);
    }
  }

  function descargarPlantilla() {
    bajar("saphirus-walker-plantilla.csv", csvPlantillaSaphirus(plantilla), "text/csv;charset=utf-8");
  }

  const pendientes = importaciones.filter((i) => i.estado === "PENDIENTE" || i.estado === "APROBANDO");

  return (
    <div className={styles.root}>
      <div className={styles.encabezado}>
        <div>
          <h1 className={styles.titulo}>Saphirus / Walker · Stock</h1>
          <p className={styles.sub}>El vendedor sube el catálogo. El administrador aprueba y recién ahí se reemplaza el stock del producto genérico.</p>
        </div>
        <div className={styles.acciones}>
          <a className={styles.boton} href="https://saphirus-walker-stocks.vercel.app" target="_blank" rel="noopener">Abrir catálogo</a>
          <a className={styles.boton} href="/panel/saphirus-catalogo">Catálogo Stock</a>
          <button className={styles.botonPrimario} onClick={descargarPlantilla}>Descargar plantilla</button>
        </div>
      </div>

      {aviso && <p className={`${styles.mensaje} ${aviso.error ? styles.mensajeError : ""}`}>{aviso.texto}</p>}

      <div className={styles.grid}>
        <div>
          <section className={styles.panel}>
            <h2 className={styles.h2}>1 · Subir catálogo</h2>
            <div className={styles.zona}>
              <div>
                <strong>Elegí el CSV de totales o el JSON de overrides</strong>
                <span>Exportá “Totales CSV” desde el catálogo de Saphirus/Walker. Acá se muestra una vista previa antes de enviar.</span>
                <input
                  className={styles.inputArchivo}
                  style={{ marginTop: 14 }}
                  type="file"
                  accept=".csv,.json,text/csv,application/json"
                  onChange={(e) => { void elegirArchivo(e.target.files?.[0]); e.target.value = ""; }}
                />
              </div>
            </div>
            {archivo && <div className={styles.archivo}>{archivo}</div>}
            {preview && (
              <>
                <Resumen resumen={preview.resumen} />
                <input
                  className={styles.buscador}
                  type="search"
                  value={busqueda}
                  onChange={(e) => setBusqueda(e.target.value)}
                  placeholder="Buscar producto, aroma, ID o marca…"
                />
                <div className={styles.tarjetas}>
                  {preview.detalle.map((f, i) => coincide(f, busqueda) ? (
                    <TarjetaStock key={claveFila(f, i)} f={f} editable={!enviadaId} onCantidad={(n) => ajustarCantidad(i, n)} />
                  ) : null)}
                </div>
                {!preview.detalle.some((f) => coincide(f, busqueda)) && <div className={styles.vacio}>No hay productos con esa búsqueda.</div>}
                <div className={styles.acciones}>
                  <button className={styles.botonPrimario} disabled={cargando || !!enviadaId || !preview.resumen.validas} onClick={subir}>
                    {cargando ? "Enviando…" : enviadaId ? `Enviada #${enviadaId}` : "Enviar a aprobación"}
                  </button>
                  <span className={styles.mini}>{enviadaId ? "Esperando aprobación del administrador. El stock no cambió." : "El stock no cambia en este paso."}</span>
                </div>
              </>
            )}
          </section>

          {seleccionada && (
            <section className={styles.panel}>
              <div className={styles.encabezado}>
                <div>
                  <h2 className={styles.h2}>Importación #{seleccionada.id}</h2>
                  <p className={styles.sub}>{seleccionada.archivo} · {seleccionada.usuario} · {fechaCorta(seleccionada.fecha)}</p>
                </div>
                <span className={`${styles.estado} ${seleccionada.estado === "PENDIENTE" ? styles.estadoPendiente : styles.estadoAprobado}`}>{ESTADOS[seleccionada.estado]}</span>
              </div>
              <Resumen resumen={seleccionada.resumen} />
              <input
                className={styles.buscador}
                type="search"
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                placeholder="Buscar producto, aroma, ID o marca…"
              />
              <div className={styles.tarjetas}>
                {seleccionada.detalle.map((f, i) => coincide(f, busqueda) ? (
                  <TarjetaStock key={claveFila(f, i)} f={f} editable={false} />
                ) : null)}
              </div>
              {!seleccionada.detalle.some((f) => coincide(f, busqueda)) && <div className={styles.vacio}>No hay productos con esa búsqueda.</div>}
              {seleccionada.aprobacion && (
                <p className={styles.mensaje}>Aprobada por {seleccionada.aprobacion.por}: {seleccionada.aprobacion.aplicados} productos. {seleccionada.aprobacion.errores.length ? `Avisos: ${seleccionada.aprobacion.errores.join("; ")}` : "Sin errores."}</p>
              )}
              {seleccionada.rechazo && <p className={styles.mensaje}>Rechazada por {seleccionada.rechazo.por}: {seleccionada.rechazo.nota}</p>}
              {admin && seleccionada.estado === "PENDIENTE" && (
                <>
                  <label className={styles.h2} style={{ display: "block", marginTop: 14 }}>Nota para la auditoría (opcional)</label>
                  <textarea className={styles.nota} value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Ej.: conteo físico del 27/11" />
                  <div className={styles.acciones}>
                    <button className={styles.botonPrimario} disabled={cargando || !seleccionada.resumen.validas} onClick={aprobar}>Aprobar y reemplazar stock</button>
                    <button className={styles.boton} disabled={cargando} onClick={rechazar}>Rechazar</button>
                  </div>
                </>
              )}
              {!admin && seleccionada.estado === "PENDIENTE" && <p className={styles.mensaje}>Esperando aprobación del administrador. No se modificó stock.</p>}
            </section>
          )}
        </div>

        <aside>
          <section className={styles.panel}>
            <h2 className={styles.h2}>{admin ? "Pendientes" : "Mis pendientes"} ({pendientes.length})</h2>
            <div className={styles.lista}>
              {pendientes.length ? pendientes.map((i) => (
                <button key={i.id} className={styles.itemLista} onClick={() => { void verDetalle(i.id); }}>
                  <strong>#{i.id} · {i.archivo}</strong>
                  <span>{i.resumen.validas} productos · {i.resumen.unidades.toLocaleString("es-AR")} unidades · {fechaCorta(i.fecha)}</span>
                </button>
              )) : <div className={styles.vacio}>No hay catálogos pendientes.</div>}
            </div>
          </section>

          <section className={styles.panel}>
            <h2 className={styles.h2}>Historial</h2>
            <div className={styles.lista}>
              {importaciones.filter((i) => i.estado !== "PENDIENTE" && i.estado !== "APROBANDO").slice(0, 12).map((i) => (
                <button key={i.id} className={styles.itemLista} onClick={() => { void verDetalle(i.id); }}>
                  <strong>#{i.id} · {ESTADOS[i.estado]}</strong>
                  <span>{i.archivo} · {fechaCorta(i.fecha)}</span>
                </button>
              ))}
              {!importaciones.some((i) => i.estado !== "PENDIENTE" && i.estado !== "APROBANDO") && <div className={styles.vacio}>Todavía no hay importaciones terminadas.</div>}
            </div>
          </section>

          <section className={styles.panel}>
            <h2 className={styles.h2}>Cómo funciona</h2>
            <p className={styles.mini}>1. Exportá Totales CSV en el catálogo.</p>
            <p className={styles.mini}>2. Subilo acá: queda pendiente.</p>
            <p className={styles.mini}>3. El administrador revisa y aprueba.</p>
            <p className={styles.mini}>4. Al aprobar se reemplaza el stock genérico y queda registrado en movimientos de stock.</p>
            <p className={styles.mini}>Sesión: {nombre} · {admin ? "administrador" : "vendedor"}.</p>
          </section>
        </aside>
      </div>
    </div>
  );
}
