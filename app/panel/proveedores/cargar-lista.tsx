"use client";
// Carga de una lista de precios en texto (pegada o desde archivo .txt/.csv). Primero simula con las reglas de
// precios; recién con "Aplicar" escribe. Las filas se vinculan por alias, por código o por elección manual.
// Si no hay vínculo exacto, se sugieren productos parecidos y la persona confirma o elige otro en la fila.
import { useState, useEffect } from "react";
import type { FilaLista, ResultadoLista } from "@/lib/scripts/importar-lista";
import { ALICUOTAS_IVA } from "@/lib/reglas-precios";
import { supabaseBrowser } from "@/lib/supabase/client";
import { Aviso, Modal, btn, btnPrimary, etiqueta, hoy, inputCls, money } from "./ui";

const SEPARADORES: [string, string][] = [["auto", "Detectar"], [";", "Punto y coma"], [",", "Coma"], ["\t", "Tabulación"], ["|", "Barra |"], ["espacios", "2 o más espacios"]];
const ESTADOS: Record<string, string> = {
  aplicar: "Se actualiza", aplicado: "Actualizado", sin_cambio: "Sin cambio", baja: "Bajó (a confirmar)", sin_vincular: "Sin vincular",
  sugerida: "Confirmar vínculo", sospechosa: "Revisar (+50%)", sin_margen: "Sin margen", invalida: "Inválida", error: "Error",
};

// Cada fila cae en un grupo: ya vinculada (alias, código o a mano), sugerida (hay que confirmarla) o sin vincular.
type Vista = "todas" | "vinculadas" | "sugeridas" | "sin_vincular";
const VISTAS: Record<Vista, string> = { todas: "Todas", vinculadas: "Vinculadas", sugeridas: "Sugeridas", sin_vincular: "Sin vincular" };
function grupoDe(f: FilaLista): Exclude<Vista, "todas"> | "otras" {
  if (f.vinculo) return "vinculadas";
  if (f.estado === "sugerida") return "sugeridas";
  if (f.estado === "sin_vincular") return "sin_vincular";
  return "otras";
}
function contar(filas: FilaLista[], v: Vista) {
  return v === "todas" ? filas.length : filas.filter((f) => grupoDe(f) === v).length;
}

function detectar(texto: string) {
  const l = texto.split(/\r?\n/).slice(0, 10).join("\n");
  const n = (s: string) => (l.match(new RegExp(s === "|" ? "\\|" : s, "g")) || []).length;
  return ([";", "\t", "|"].find((s) => n(s) >= 2) ?? (/\S {2,}\S/.test(l) ? "espacios" : ","));
}

// Buscador de producto para una fila: escribís parte del nombre (palabras sueltas, sin importar acentos ni mayúsculas).
const sinAcentos = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
function BuscarProducto({ sugeridas, catalogo, valorActual, disabled, onElegir }: {
  sugeridas: { id_producto: number; producto: string; score: number }[];
  catalogo: { id_producto: number; nombre: string }[];
  valorActual: number | undefined; disabled: boolean; onElegir: (id: number | null) => void;
}) {
  const [q, setQ] = useState("");
  const [abierto, setAbierto] = useState(false);
  const palabras = sinAcentos(q).split(/\s+/).filter(Boolean);
  const nombreActual = valorActual ? catalogo.find((p) => p.id_producto === valorActual)?.nombre : null;
  const coincidencias = palabras.length
    ? catalogo.filter((p) => palabras.every((w) => sinAcentos(p.nombre).includes(w))).slice(0, 15)
    : sugeridas.length ? [] : catalogo.slice(0, 15);
  return (
    <div className="relative min-w-72">
      <input
        className={inputCls + " text-xs py-1"}
        disabled={disabled}
        placeholder={nombreActual ?? "Buscar producto (escribí parte del nombre)"}
        value={q}
        onFocus={() => setAbierto(true)}
        onBlur={() => setAbierto(false)}
        onChange={(e) => { setQ(e.target.value); setAbierto(true); }}
      />
      {abierto && (
        <div className="absolute z-10 mt-1 max-h-72 w-full overflow-auto rounded-md border border-line bg-panel shadow-lg">
          {!q && sugeridas.length > 0 && (
            <div className="px-2 pt-1 text-[11px] uppercase text-muted">Parecidos</div>
          )}
          {!q && sugeridas.map((s) => (
            <button key={`s${s.id_producto}`} onMouseDown={(e) => { e.preventDefault(); onElegir(s.id_producto); setQ(""); }}
              className="block w-full px-2 py-1.5 text-left text-xs hover:bg-hover">
              {s.producto} <span className="text-muted">({Math.round(s.score * 100)}%)</span>
            </button>
          ))}
          {!q && sugeridas.length > 0 && <div className="px-2 pt-1 text-[11px] uppercase text-muted">Todos</div>}
          {coincidencias.map((p) => (
            <button key={p.id_producto} onMouseDown={(e) => { e.preventDefault(); onElegir(p.id_producto); setQ(""); }}
              className="block w-full px-2 py-1.5 text-left text-xs hover:bg-hover">
              {p.nombre}
            </button>
          ))}
          {palabras.length > 0 && coincidencias.length === 0 && (
            <div className="px-2 py-1.5 text-xs text-muted">Sin resultados para &quot;{q}&quot;</div>
          )}
          {valorActual && (
            <button onMouseDown={(e) => { e.preventDefault(); onElegir(null); setQ(""); }}
              className="block w-full border-t border-line px-2 py-1.5 text-left text-xs text-neutral-500 hover:bg-hover">
              Quitar vínculo
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export default function CargarLista({ proveedor, onCerrar, onListo, textoInicial, ivaInicial, fechaInicial }: {
  proveedor: { id_proveedor: number; razon_social: string }; onCerrar: () => void; onListo: () => void;
  // Texto "descripcion;precio;codigo" leído del documento: llega cargado y listo para simular.
  textoInicial?: string;
  // Si la lectura detectó que los precios de la lista incluyen IVA.
  ivaInicial?: boolean | null;
  // Fecha de la lista leída del documento (AAAA-MM-DD): con ella se arman el Nro y el IdLista.
  fechaInicial?: string | null;
}) {
  const [texto, setTexto] = useState(textoInicial ?? "");
  // El costo base es neto: si la lista trae IVA incluido, el costo es precio ÷ 1,21.
  const [conIva, setConIva] = useState(ivaInicial === true);
  const [ivaLista, setIvaLista] = useState("21"); // alícuota requerida cuando la lista trae IVA incluido (Sí)
  const [nombre, setNombre] = useState(`Lista ${proveedor.razon_social} ${hoy()}`);
  const [fecha, setFecha] = useState(fechaInicial || hoy());
  const [sep, setSep] = useState(textoInicial ? ";" : "auto");
  const [cab, setCab] = useState(false);
  const [col, setCol] = useState({ descripcion: "1", precio: "2", codigo: textoInicial ? "3" : "", descuento: "", precio_sugerido: "", kg: "" });
  const [marca, setMarca] = useState("");
  const [costoTipo, setCostoTipo] = useState<"" | "sin_iva_sin_desc" | "sin_iva_con_desc" | "con_iva_sin_desc" | "con_iva_con_desc">("");
  const [res, setRes] = useState<ResultadoLista | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [vinculos, setVinculos] = useState<Record<number, number>>({}); // nº de fila → id_producto elegido a mano
  const [vista, setVista] = useState<Vista>("todas");
  // Ly: los OCR de las listas ya están en Drive (Proveedores/<prov>/Listas/*.pdfOcr.csv).
  const [archivosDrive, setArchivosDrive] = useState<{ id: string; nombre: string; modificado: string | null; contenido: string | null }[]>([]);
  const [avisoDrive, setAvisoDrive] = useState("");
  // Archivo del que salió el texto (Drive o local), para guardarlo con la lista.
  const [archivo, setArchivo] = useState<{ nombre: string; id_drive: string | null } | null>(null);

  useEffect(() => {
    let vivo = true;
    fetch(`/api/admin/listas/archivos?proveedor=${proveedor.id_proveedor}`)
      .then((r) => r.json())
      .then((j) => { if (vivo) { setArchivosDrive(j.archivos ?? []); setAvisoDrive(j.aviso ?? j.error ?? ""); } })
      .catch(() => { if (vivo) setAvisoDrive("No se pudo leer Drive."); });
    return () => { vivo = false; };
  }, [proveedor.id_proveedor]);

  async function leerArchivo(f: File | undefined) {
    if (!f) return;
    if (f.size > 5_000_000) return setError("El archivo pesa más de 5 MB");
    setTexto(await f.text()); setRes(null); setVinculos({});
    setArchivo({ nombre: f.name, id_drive: null });
  }

  // Elegir (o quitar) un producto en una fila vuelve a simular, para que la fila pase a "Se actualiza" o vuelva a pendiente.
  function elegir(fila: number, valor: string) {
    const nuevo = { ...vinculos };
    if (valor) nuevo[fila] = Number(valor); else delete nuevo[fila];
    setVinculos(nuevo);
    enviar(false, nuevo);
  }

  async function enviar(aplicar: boolean, vin: Record<number, number> = vinculos, registrar = false) {
    setBusy(true); setError(null);
    const s = sep === "auto" ? detectar(texto) : sep;
    // "2 o más espacios": se pasa a tabulaciones para el lector CSV.
    const contenido = s === "espacios" ? texto.split(/\r?\n/).map((l) => l.trim().replace(/\s{2,}/g, "\t")).join("\n") : texto;
    const mapeo = {
      tipo_origen: "CSV", separador_csv: s === "espacios" ? "\t" : s, fila_inicio: cab ? 2 : 1,
      columna_descripcion: col.descripcion, columna_precio: col.precio,
      columna_codigo: col.codigo || null, columna_descuento: col.descuento || null,
      columna_precio_sugerido: col.precio_sugerido || null, columna_kg: col.kg || null,
    };
    try {
      const pedir = () => fetch("/api/admin/listas/importar", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id_proveedor: proveedor.id_proveedor, contenido, nombre_lista: nombre, fecha_lista: fecha, mapeo, aplicar, registrar, vinculos_confirmados: vin, lista_con_iva: conIva, lista_iva_pct: conIva ? Number(ivaLista) : undefined, marca: marca || undefined, costo_tipo: costoTipo || undefined, archivo_path: archivo?.nombre, id_archivo_drive: archivo?.id_drive ?? undefined }),
      });
      let r = await pedir();
      // La sesión pudo vencer con la pantalla abierta: se refresca y se reintenta una sola vez.
      if (r.status === 401) {
        try { await supabaseBrowser().auth.refreshSession(); } catch { /* si tampoco se puede, se avisa abajo */ }
        r = await pedir();
      }
      // El servidor puede contestar una página de error (no JSON): se avisa lo que pasó en vez de "Unexpected token '<'".
      const crudo = await r.text();
      let j: Record<string, unknown> = {};
      try { j = JSON.parse(crudo); } catch { j = {}; }
      if (r.status === 401) setError("Se venció la sesión. Recargá la página (F5) y volvé a entrar; después repetí la carga.");
      else if (!r.ok) setError(j.errores instanceof Array && j.errores.length ? j.errores.join(" · ") : String(j.error ?? `El servidor respondió ${r.status} sin detalle. Revisá el log del Worker.`));
      else if (!Object.keys(j).length) setError(`El servidor devolvió una respuesta que no es JSON (${r.status}).${crudo ? ` Empieza con: ${crudo.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, 140)}` : ""}`);
      else { setRes(j as unknown as ResultadoLista); if (aplicar) onListo(); }
    } catch (e) { setError(String(e)); } finally { setBusy(false); }
  }

  const aAplicar = res?.filas.filter((f) => f.estado === "aplicar").length ?? 0;
  const campoCol = (k: keyof typeof col, label: string) => (
    <label><span className={etiqueta}>{label}</span>
      <input className={inputCls} value={col[k]} onChange={(e) => { setCol({ ...col, [k]: e.target.value }); setRes(null); }} placeholder="—" />
    </label>
  );

  return (
    <Modal titulo={`Cargar lista · ${proveedor.razon_social}`} subtitulo="Pegá la lista en texto o elegí un .txt / .csv. Primero se simula; nada se escribe hasta Aplicar." onCerrar={onCerrar} ancho="max-w-7xl">
      <div className="space-y-3">
        {/* Archivos ya escaneados en Drive: se cargan sin subir nada */}
        <div className="rounded-lg border border-line p-3">
          <p className={etiqueta}>Archivos en Drive · Listas de {proveedor.razon_social}</p>
          {avisoDrive && <p className="text-sm text-muted">{avisoDrive}</p>}
          {archivosDrive.length > 0 ? (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <select className={inputCls + " max-w-xl"} defaultValue=""
                aria-label="Elegir archivo de lista desde Drive"
                onChange={(e) => {
                  const a = archivosDrive.find((x) => x.id === e.target.value);
                  if (!a?.contenido) return;
                  setTexto(a.contenido); setRes(null); setVinculos({});
                  setArchivo({ nombre: a.nombre, id_drive: a.id });
                  setNombre(a.nombre.replace(/\.(pdf)?Ocr\.csv$/i, "").replace(/\.csv$/i, ""));
                }}>
                <option value="">Elegí un archivo escaneado…</option>
                {archivosDrive.map((a) => (
                  <option key={a.id} value={a.id} disabled={!a.contenido}>
                    {a.nombre}{a.modificado ? ` · ${new Date(a.modificado).toLocaleDateString("es-AR")}` : ""}{a.contenido ? "" : " (sin leer)"}
                  </option>
                ))}
              </select>
              <span className="text-xs text-muted">Al elegirlo se carga abajo y se simula igual que si lo pegaras.</span>
            </div>
          ) : null}
          <p className="mt-2 text-xs text-muted">
            Si la web no puede leer Drive, elegí acá el CSV que dejó el OCR en tu carpeta local:
            <code className="mx-1">Comprobantes Recibidos / Proveedores / {proveedor.razon_social} / Listas / *.pdfOcr.csv</code>
          </p>
          <label className="mt-2 inline-flex cursor-pointer items-center gap-2 rounded-md border border-accent bg-accent px-4 py-2 text-sm font-semibold text-accent-fg hover:opacity-90">
            📄 Elegir el CSV escaneado
            <input type="file" accept=".csv,.txt,text/csv,text/plain" className="hidden" onChange={(e) => leerArchivo(e.target.files?.[0])} />
          </label>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="sm:col-span-2"><span className={etiqueta}>Nombre de la lista</span><input className={inputCls} value={nombre} onChange={(e) => setNombre(e.target.value)} /></label>
          <label><span className={etiqueta}>Fecha de la lista</span><input type="date" className={inputCls} value={fecha} onChange={(e) => setFecha(e.target.value)} /></label>
          <div className="flex flex-wrap items-center gap-2 text-sm sm:col-span-3">
            <span>La lista trae precios con IVA incluido:</span>
            <select className={inputCls + " max-w-[90px]"} value={conIva ? "si" : "no"} onChange={(e) => { setConIva(e.target.value === "si"); setRes(null); }}>
              <option value="no">No</option><option value="si">Sí</option>
            </select>
            {conIva && (
              <select className={inputCls + " max-w-[110px]"} aria-label="Alícuota del IVA incluido" value={ivaLista} onChange={(e) => { setIvaLista(e.target.value); setRes(null); }}>
                {ALICUOTAS_IVA.map((a) => <option key={a} value={a}>{String(a).replace(".", ",")}%</option>)}
              </select>
            )}
            <span className="text-xs text-muted">{conIva ? `El costo base es precio ÷ ${(1 + Number(ivaLista) / 100).toLocaleString("es-AR", { maximumFractionDigits: 3 })}.` : "El costo base es el precio de la lista."}</span>
          </div>
          <label><span className={etiqueta}>Marca (opcional)</span><input className={inputCls} value={marca} onChange={(e) => setMarca(e.target.value)} placeholder="Ej. Eukanuba" /></label>
          <label><span className={etiqueta}>Costo (tipo)</span>
            <select className={inputCls} value={costoTipo} onChange={(e) => setCostoTipo(e.target.value as typeof costoTipo)}>
              <option value="">Sin definir</option>
              <option value="sin_iva_sin_desc">Sin IVA sin desc.</option>
              <option value="sin_iva_con_desc">Sin IVA con desc.</option>
              <option value="con_iva_sin_desc">Con IVA sin desc.</option>
              <option value="con_iva_con_desc">Con IVA con desc.</option>
            </select>
          </label>
        </div>
        <textarea rows={8} className={inputCls + " font-mono text-xs"} value={texto} onChange={(e) => { setTexto(e.target.value); setRes(null); setVinculos({}); }}
          placeholder={"Cat Chow Adulto Carne 15kg;45000\nDog Chow Cachorro 21kg;52300,50"} />
        <div className="flex flex-wrap items-end gap-3">
          <label><span className={etiqueta}>Separador</span>
            <select className={inputCls} value={sep} onChange={(e) => { setSep(e.target.value); setRes(null); }}>{SEPARADORES.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
          </label>
          <label className="flex items-center gap-2 text-sm pb-2"><input type="checkbox" className="accent-accent" checked={cab} onChange={(e) => { setCab(e.target.checked); setRes(null); }} />La primera fila es cabecera</label>
        </div>
        <div>
          <p className="text-xs text-muted mb-1">Columnas: número (1 = primera), letra (A) o el nombre de la cabecera.</p>
          <div className="grid gap-3 grid-cols-2 sm:grid-cols-3 lg:grid-cols-6">
            {campoCol("descripcion", "Descripción")}{campoCol("precio", "Precio")}{campoCol("codigo", "Código (opcional)")}{campoCol("descuento", "Descuento % (opcional)")}{campoCol("precio_sugerido", "Precio sugerido (opcional)")}{campoCol("kg", "Kg/U (opcional)")}
          </div>
        </div>
        {error && <Aviso>{error}</Aviso>}

        {res && (
          <>
            <Aviso ok>{res.estado === "simulado" ? "Simulación" : "Aplicado"}: {Object.entries(res.resumen).map(([k, n]) => `${n} ${ESTADOS[k] ?? k}`).join(" · ")}</Aviso>
            <div className="flex flex-wrap gap-2">
              {(Object.keys(VISTAS) as Vista[]).map((v) => (
                <button key={v} onClick={() => setVista(v)} className={btn + " text-xs py-1" + (vista === v ? " ring-1 ring-accent" : "")}>
                  {VISTAS[v]} ({contar(res.filas, v)})
                </button>
              ))}
            </div>
            <div className="max-h-[55vh] overflow-auto rounded-md border border-line">
              <table className="w-full text-xs">
                <thead className="sticky top-0 bg-hover"><tr>
                  {["Fila", "Descripción en la lista", "Producto", "Costo", "Público", "Estado"].map((h) => <th key={h} className="px-2 py-1.5 text-left font-semibold text-muted">{h}</th>)}
                </tr></thead>
                <tbody className="divide-y divide-line">
                  {res.filas.filter((f) => vista === "todas" || grupoDe(f) === vista).map((f: FilaLista) => (
                    <tr key={f.fila} title={f.detalle}>
                      <td className="px-2 py-1 text-muted">{f.fila}</td>
                      <td className="px-2 py-1">{f.descripcion}</td>
                      <td className="px-2 py-1 min-w-48">
                        {f.estado === "sugerida" || f.estado === "sin_vincular" ? (
                          <div className="flex items-center gap-1">
                          {f.estado === "sugerida" && f.sugerencias?.[0] && (
                            <button disabled={busy} onClick={() => elegir(f.fila, String(f.sugerencias![0].id_producto))} className={btn + " text-xs py-1 whitespace-nowrap"}>
                              Confirmar
                            </button>
                          )}
                          <BuscarProducto
                            sugeridas={f.sugerencias ?? []}
                            catalogo={res.catalogo ?? []}
                            valorActual={vinculos[f.fila]}
                            disabled={busy}
                            onElegir={(id) => elegir(f.fila, id ? String(id) : "")}
                          />
                          </div>
                        ) : (
                          <>{f.producto ?? "—"}{f.vinculo === "codigo_comprobante" ? " (por código)" : ""}{f.vinculo === "manual" ? " (a mano)" : ""}</>
                        )}
                      </td>
                      <td className="px-2 py-1 whitespace-nowrap">{f.costo_nuevo != null ? `${money(f.costo_anterior ?? 0)} → ${money(f.costo_nuevo)}` : "—"}</td>
                      <td className="px-2 py-1 whitespace-nowrap">{f.precio_publico_nuevo != null ? `${money(f.precio_publico_anterior ?? 0)} → ${money(f.precio_publico_nuevo)}` : "—"}</td>
                      <td className="px-2 py-1 whitespace-nowrap">{ESTADOS[f.estado] ?? f.estado}{f.estado !== "aplicar" && f.estado !== "aplicado" ? <span className="block text-muted">{f.detalle}</span> : null}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {res.filas.some((f) => f.estado === "sugerida" || f.estado === "sin_vincular") && (
              <p className="text-xs text-muted">Sugeridas: son parecidas, no iguales. Confirmá la sugerencia o elegí otro producto. Al aplicar, cada vínculo confirmado queda guardado como alias y la próxima lista lo toma sola.</p>
            )}
          </>
        )}

        <div className="flex gap-2">
          <button onClick={onCerrar} className={btn + " flex-1"}>Cerrar</button>
          <button onClick={() => enviar(false)} disabled={!texto.trim() || busy} className={btn + " flex-1"}>{busy ? "Procesando…" : "Simular"}</button>
          <button onClick={() => enviar(false, vinculos, true)} disabled={!texto.trim() || busy} className={btn + " flex-1"}
            title="Deja la lista cargada con sus productos y la comparación; no cambia costos ni precios">Cargar lista (pendiente de confirmar)</button>
          <button onClick={() => enviar(true)} disabled={!res || res.estado !== "simulado" || !aAplicar || busy} className={btnPrimary + " flex-1"}>
            Aplicar {aAplicar ? `(${aAplicar})` : ""}
          </button>
        </div>
      </div>
    </Modal>
  );
}
