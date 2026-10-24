"use client";
// Carga de una lista de precios en texto (pegada o desde archivo .txt/.csv). Primero simula con las reglas de
// precios; recién con "Aplicar" escribe. Las filas se vinculan por alias del proveedor o por código de sus comprobantes.
import { useState } from "react";
import type { FilaLista, ResultadoLista } from "@/lib/scripts/importar-lista";
import { Aviso, Modal, btn, btnPrimary, etiqueta, hoy, inputCls, money } from "./ui";

const SEPARADORES: [string, string][] = [["auto", "Detectar"], [";", "Punto y coma"], [",", "Coma"], ["\t", "Tabulación"], ["|", "Barra |"], ["espacios", "2 o más espacios"]];
const ESTADOS: Record<string, string> = {
  aplicar: "Se actualiza", aplicado: "Actualizado", sin_cambio: "Sin cambio", baja: "Bajó (a confirmar)", sin_vincular: "Sin vincular",
  sospechosa: "Revisar (+50%)", sin_margen: "Sin margen", invalida: "Inválida", error: "Error",
};

function detectar(texto: string) {
  const l = texto.split(/\r?\n/).slice(0, 10).join("\n");
  const n = (s: string) => (l.match(new RegExp(s === "|" ? "\\|" : s, "g")) || []).length;
  return ([";", "\t", "|"].find((s) => n(s) >= 2) ?? (/\S {2,}\S/.test(l) ? "espacios" : ","));
}

export default function CargarLista({ proveedor, onCerrar, onListo }: {
  proveedor: { id_proveedor: number; razon_social: string }; onCerrar: () => void; onListo: () => void;
}) {
  const [texto, setTexto] = useState("");
  const [nombre, setNombre] = useState(`Lista ${proveedor.razon_social} ${hoy()}`);
  const [fecha, setFecha] = useState(hoy());
  const [sep, setSep] = useState("auto");
  const [cab, setCab] = useState(false);
  const [col, setCol] = useState({ descripcion: "1", precio: "2", codigo: "", descuento: "" });
  const [res, setRes] = useState<ResultadoLista | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function leerArchivo(f: File | undefined) {
    if (!f) return;
    if (f.size > 5_000_000) return setError("El archivo pesa más de 5 MB");
    setTexto(await f.text()); setRes(null);
  }

  async function enviar(aplicar: boolean) {
    setBusy(true); setError(null);
    const s = sep === "auto" ? detectar(texto) : sep;
    // "2 o más espacios": se pasa a tabulaciones para el lector CSV.
    const contenido = s === "espacios" ? texto.split(/\r?\n/).map((l) => l.trim().replace(/\s{2,}/g, "\t")).join("\n") : texto;
    const mapeo = {
      tipo_origen: "CSV", separador_csv: s === "espacios" ? "\t" : s, fila_inicio: cab ? 2 : 1,
      columna_descripcion: col.descripcion, columna_precio: col.precio,
      columna_codigo: col.codigo || null, columna_descuento: col.descuento || null,
    };
    try {
      const r = await fetch("/api/admin/listas/importar", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id_proveedor: proveedor.id_proveedor, contenido, nombre_lista: nombre, fecha_lista: fecha, mapeo, aplicar }),
      });
      const j = await r.json();
      if (!r.ok) setError(j.errores?.join(" · ") || j.error || `Error ${r.status}`);
      else { setRes(j); if (aplicar) onListo(); }
    } catch (e) { setError(String(e)); } finally { setBusy(false); }
  }

  const aAplicar = res?.filas.filter((f) => f.estado === "aplicar").length ?? 0;
  const campoCol = (k: keyof typeof col, label: string) => (
    <label><span className={etiqueta}>{label}</span>
      <input className={inputCls} value={col[k]} onChange={(e) => { setCol({ ...col, [k]: e.target.value }); setRes(null); }} placeholder="—" />
    </label>
  );

  return (
    <Modal titulo={`Cargar lista · ${proveedor.razon_social}`} subtitulo="Pegá la lista en texto o elegí un .txt / .csv. Primero se simula; nada se escribe hasta Aplicar." onCerrar={onCerrar} ancho="max-w-5xl">
      <div className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="sm:col-span-2"><span className={etiqueta}>Nombre de la lista</span><input className={inputCls} value={nombre} onChange={(e) => setNombre(e.target.value)} /></label>
          <label><span className={etiqueta}>Fecha de la lista</span><input type="date" className={inputCls} value={fecha} onChange={(e) => setFecha(e.target.value)} /></label>
        </div>
        <textarea rows={8} className={inputCls + " font-mono text-xs"} value={texto} onChange={(e) => { setTexto(e.target.value); setRes(null); }}
          placeholder={"Cat Chow Adulto Carne 15kg;45000\nDog Chow Cachorro 21kg;52300,50"} />
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-sm"><span className={etiqueta}>Archivo</span><input type="file" accept=".txt,.csv,text/plain,text/csv" onChange={(e) => leerArchivo(e.target.files?.[0])} className="text-sm" /></label>
          <label><span className={etiqueta}>Separador</span>
            <select className={inputCls} value={sep} onChange={(e) => { setSep(e.target.value); setRes(null); }}>{SEPARADORES.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
          </label>
          <label className="flex items-center gap-2 text-sm pb-2"><input type="checkbox" className="accent-accent" checked={cab} onChange={(e) => { setCab(e.target.checked); setRes(null); }} />La primera fila es cabecera</label>
        </div>
        <div>
          <p className="text-xs text-muted mb-1">Columnas: número (1 = primera), letra (A) o el nombre de la cabecera.</p>
          <div className="grid gap-3 grid-cols-2 sm:grid-cols-4">
            {campoCol("descripcion", "Descripción")}{campoCol("precio", "Precio")}{campoCol("codigo", "Código (opcional)")}{campoCol("descuento", "Descuento % (opcional)")}
          </div>
        </div>
        {error && <Aviso>{error}</Aviso>}

        {res && (
          <>
            <Aviso ok>{res.estado === "simulado" ? "Simulación" : "Aplicado"}: {Object.entries(res.resumen).map(([k, n]) => `${n} ${ESTADOS[k] ?? k}`).join(" · ")}</Aviso>
            <div className="max-h-80 overflow-auto rounded-md border border-line">
              <table className="w-full text-xs">
                <thead className="sticky top-0 bg-hover"><tr>
                  {["Fila", "Descripción en la lista", "Producto", "Costo", "Público", "Estado"].map((h) => <th key={h} className="px-2 py-1.5 text-left font-semibold text-muted">{h}</th>)}
                </tr></thead>
                <tbody className="divide-y divide-line">
                  {res.filas.map((f: FilaLista) => (
                    <tr key={f.fila} title={f.detalle}>
                      <td className="px-2 py-1 text-muted">{f.fila}</td>
                      <td className="px-2 py-1">{f.descripcion}</td>
                      <td className="px-2 py-1">{f.producto ?? "—"}{f.vinculo === "codigo_comprobante" ? " (por código)" : ""}</td>
                      <td className="px-2 py-1 whitespace-nowrap">{f.costo_nuevo != null ? `${money(f.costo_anterior ?? 0)} → ${money(f.costo_nuevo)}` : "—"}</td>
                      <td className="px-2 py-1 whitespace-nowrap">{f.precio_publico_nuevo != null ? `${money(f.precio_publico_anterior ?? 0)} → ${money(f.precio_publico_nuevo)}` : "—"}</td>
                      <td className="px-2 py-1 whitespace-nowrap">{ESTADOS[f.estado] ?? f.estado}{f.estado !== "aplicar" && f.estado !== "aplicado" ? <span className="block text-muted">{f.detalle}</span> : null}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {res.filas.some((f) => f.estado === "sin_vincular") && (
              <p className="text-xs text-muted">Las filas sin vincular no tienen alias con este proveedor: vinculalas una vez desde Mapeo de ítems (al cargar sus comprobantes) y la próxima lista las toma.</p>
            )}
          </>
        )}

        <div className="flex gap-2">
          <button onClick={onCerrar} className={btn + " flex-1"}>Cerrar</button>
          <button onClick={() => enviar(false)} disabled={!texto.trim() || busy} className={btn + " flex-1"}>{busy ? "Procesando…" : "Simular"}</button>
          <button onClick={() => enviar(true)} disabled={!res || res.estado !== "simulado" || !aAplicar || busy} className={btnPrimary + " flex-1"}>
            Aplicar {aAplicar ? `(${aAplicar})` : ""}
          </button>
        </div>
      </div>
    </Modal>
  );
}
