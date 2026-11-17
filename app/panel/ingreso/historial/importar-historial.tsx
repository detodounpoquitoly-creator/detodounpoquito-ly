"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { traerTodo } from "@/lib/supabase/todo";
import { mensajeError } from "@/lib/mensaje-error";

type Prod = { id_producto: number; codigo_interno: string; nombre: string };
type Fila = {
  linea: number; codigo: string; nombre: string; ingresos: number; stock: number | null; vencimiento: string | null;
  id_producto: number | null; match: "codigo" | "nombre" | "no";
};

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();

// Numero tolerante: acepta 1.057,00 (es-AR), 22.595,23, 595.23 (OCR) y 7.686 (miles sin decimales).
function num(s: string): number {
  let t = String(s ?? "").trim().replace(/[\s\u00a0]/g, "");
  if (!t) return 0;
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, "");
  const n = Number(t);
  return Number.isFinite(n) ? n : 0;
}

// Fecha dd/mm/aaaa -> aaaa-mm-dd
function fecha(s: string): string | null {
  const m = String(s ?? "").trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!m) return null;
  return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
}

// CSV simple con comillas (y delimitador configurable).
function csv(texto: string, delim: string): string[][] {
  const filas: string[][] = [];
  let campo = "", fila: string[] = [], enComillas = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (enComillas) {
      if (c === '"' && texto[i + 1] === '"') { campo += '"'; i++; }
      else if (c === '"') enComillas = false;
      else campo += c;
    } else if (c === '"') enComillas = true;
    else if (c === delim) { fila.push(campo); campo = ""; }
    else if (c === "\n") { fila.push(campo); filas.push(fila); fila = []; campo = ""; }
    else if (c !== "\r") campo += c;
  }
  if (campo !== "" || fila.length) { fila.push(campo); filas.push(fila); }
  return filas;
}

export default function ImportarHistorial() {
  const sb = useMemo(() => supabaseBrowser(), []);
  const inputRef = useRef<HTMLInputElement>(null);
  const [prods, setProds] = useState<Prod[]>([]);
  const [filas, setFilas] = useState<Fila[]>([]);
  const [hasta, setHasta] = useState(new Date().toLocaleDateString("en-CA", { timeZone: "America/Argentina/Buenos_Aires" }));
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [soloNoMatch, setSoloNoMatch] = useState(true);

  useEffect(() => {
    traerTodo<Prod>((a, b) => sb.from("productos").select("id_producto,codigo_interno,nombre").order("id_producto").range(a, b))
      .then((r) => { if (r.error) setMsg(mensajeError(r.error)); else setProds(r.data ?? []); });
  }, [sb]);

  const porCod = useMemo(() => new Map(prods.map((p) => [String(p.codigo_interno ?? "").toUpperCase().trim(), p])), [prods]);
  const porNom = useMemo(() => new Map(prods.map((p) => [norm(p.nombre), p])), [prods]);

  async function leerArchivo(f: File) {
    setMsg("");
    const texto = await f.text();
    const primera = texto.split(/\r?\n/).find((l) => l.trim().length > 0) ?? "";
    const delim = primera.includes("\t") ? "\t" : primera.includes(";") ? ";" : ",";
    const matriz = csv(texto, delim).filter((l) => l.some((c) => c.trim() !== ""));
    // Busca el encabezado (la planilla puede tener titulos arriba).
    const idxHead = matriz.findIndex((l) => l.some((c) => norm(c) === "idproducto"));
    if (idxHead < 0) { setMsg("No encontré la columna IdProducto. Revisá el archivo."); return; }
    const head = matriz[idxHead].map((c) => norm(c));
    const col = (nombres: string[]) => head.findIndex((h) => nombres.some((n) => h === n || h.startsWith(n)));
    const cId = col(["idproducto"]), cNom = col(["producto"]), cIng = col(["ingresos"]), cVenc = col(["vencimiento"]), cStock = col(["stock"]);

    const out: Fila[] = [];
    for (let i = idxHead + 1; i < matriz.length; i++) {
      const l = matriz[i];
      const codigo = (cId >= 0 ? l[cId] : "").trim();
      const nombre = (cNom >= 0 ? l[cNom] : "").trim();
      if (!codigo && !nombre) continue;
      const pCod = porCod.get(codigo.toUpperCase());
      const pNom = porNom.get(norm(nombre));
      const p = pCod ?? pNom ?? null;
      out.push({
        linea: i + 1, codigo, nombre,
        ingresos: cIng >= 0 ? num(l[cIng]) : 0,
        stock: cStock >= 0 && String(l[cStock] ?? "").trim() !== "" ? num(l[cStock]) : null,
        vencimiento: cVenc >= 0 ? fecha(l[cVenc]) : null,
        id_producto: p?.id_producto ?? null,
        match: pCod ? "codigo" : pNom ? "nombre" : "no",
      });
    }
    setFilas(out);
    setMsg(`${out.length} filas leídas · ${out.filter((x) => x.id_producto).length} con producto · ${out.filter((x) => !x.id_producto).length} sin match`);
  }

  async function importar() {
    const conProducto = filas.filter((f) => f.id_producto);
    if (conProducto.length === 0) return setMsg("No hay filas con producto para importar.");
    // La planilla puede traer dos filas para el mismo producto (código y nombre): se queda la de más ingresos.
    const unicos = new Map<number, Fila>();
    for (const f of conProducto) {
      const prev = unicos.get(f.id_producto!);
      if (!prev || f.ingresos > prev.ingresos) unicos.set(f.id_producto!, f);
    }
    const repetidas = conProducto.length - unicos.size;
    setBusy(true); setMsg("");
    const res = await fetch("/api/admin/productos/historial", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ hasta, filas: [...unicos.values()].map((f) => ({ id_producto: f.id_producto, ingresos: f.ingresos, vencimiento: f.vencimiento, stock_referencia: f.stock })) }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok && res.status !== 207) return setMsg(data.error ?? "No se pudo importar");
    setMsg(`Importados ${data.guardadas ?? 0} productos (${repetidas} filas repetidas unificadas).${data.errores?.length ? " Avisos: " + data.errores.join("; ") : ""}`);
  }

  const visibles = filas.filter((f) => !soloNoMatch || !f.id_producto);
  const sinMatch = filas.filter((f) => !f.id_producto).length;

  return (
    <div className="space-y-4">
      <div className="grid gap-3 rounded-xl border border-line bg-panel p-4 sm:grid-cols-3">
        <label className="text-sm">
          Archivo (CSV)
          <input ref={inputRef} type="file" accept=".csv,.txt,text/csv" className="mt-1 block w-full text-sm"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) void leerArchivo(f); }} />
        </label>
        <label className="text-sm">
          Corte del historial (hasta)
          <input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} className="mt-1 block w-full rounded-lg border border-line bg-panel px-3 py-2" />
        </label>
        <div className="flex items-end">
          <button onClick={importar} disabled={busy || filas.length === 0} className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white disabled:opacity-40">
            {busy ? "Importando…" : "Importar"}
          </button>
        </div>
      </div>

      {msg && <p className="text-sm font-semibold">{msg}</p>}

      {filas.length > 0 && (
        <>
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <label className="flex items-center gap-2"><input type="checkbox" checked={soloNoMatch} onChange={(e) => setSoloNoMatch(e.target.checked)} /> Mostrar sólo sin match ({sinMatch})</label>
            <span className="text-muted">{visibles.length} filas en pantalla · {filas.length} leídas</span>
          </div>
          <div className="max-h-[520px] overflow-auto rounded-lg border border-line">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-hover">
                <tr>
                  <th className="p-2 text-left text-xs text-muted">Línea</th>
                  <th className="p-2 text-left text-xs text-muted">Código</th>
                  <th className="p-2 text-left text-xs text-muted">Producto (planilla)</th>
                  <th className="p-2 text-left text-xs text-muted">Producto del sistema</th>
                  <th className="p-2 text-right text-xs text-muted">Ingresos</th>
                  <th className="p-2 text-left text-xs text-muted">Vencimiento</th>
                  <th className="p-2 text-right text-xs text-muted">Stock ref.</th>
                  <th className="p-2 text-left text-xs text-muted">Match</th>
                </tr>
              </thead>
              <tbody>
                {visibles.slice(0, 300).map((f) => {
                  const p = f.id_producto ? prods.find((x) => x.id_producto === f.id_producto) : null;
                  return (
                    <tr key={f.linea} className="border-t border-line">
                      <td className="p-2 font-mono text-xs">{f.linea}</td>
                      <td className="p-2 font-mono text-xs">{f.codigo || "—"}</td>
                      <td className="p-2">{f.nombre}</td>
                      <td className="p-2">{p ? p.nombre : <span className="text-muted">—</span>}</td>
                      <td className="p-2 text-right font-mono">{f.ingresos.toLocaleString("es-AR")}</td>
                      <td className="p-2">{f.vencimiento ? new Date(f.vencimiento + "T12:00").toLocaleDateString("es-AR") : "—"}</td>
                      <td className="p-2 text-right font-mono">{f.stock == null ? "—" : f.stock.toLocaleString("es-AR")}</td>
                      <td className="p-2">
                        {f.match === "codigo" ? <span className="text-green-600">código</span>
                          : f.match === "nombre" ? <span className="text-accent">nombre</span>
                          : <span className="text-red-600">sin match</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {visibles.length > 300 && <p className="text-xs text-muted">Mostrando 300 de {visibles.length}. El import toma todas.</p>}
        </>
      )}
    </div>
  );
}
