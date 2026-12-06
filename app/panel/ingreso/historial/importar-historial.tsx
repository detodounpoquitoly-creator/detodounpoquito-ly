"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { traerTodo } from "@/lib/supabase/todo";
import { mensajeError } from "@/lib/mensaje-error";

type Prod = { id_producto: number; codigo_interno: string; nombre: string };
type Fila = {
  linea: number; codigo: string; nombre: string; categoria: string; ean: string; costo: number;
  ingresos: number; stock: number | null; vencimiento: string | null;
  id_producto: number | null; match: "codigo" | "nombre" | "no"; ignorar?: boolean;
};

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const codNuevo = () => Array.from(crypto.getRandomValues(new Uint8Array(4))).map((b) => b.toString(16).padStart(2, "0").toUpperCase()).join("");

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
  const [soloResolver, setSoloResolver] = useState(false);
  const [buscas, setBuscas] = useState<Record<number, string>>({});

  useEffect(() => {
    traerTodo<Prod>((a, b) => sb.from("productos").select("id_producto,codigo_interno,nombre").order("id_producto").range(a, b))
      .then((r) => { if (r.error) setMsg(mensajeError(r.error)); else setProds(r.data ?? []); });
  }, [sb]);

  const porCod = useMemo(() => new Map(prods.map((p) => [String(p.codigo_interno ?? "").toUpperCase().trim(), p])), [prods]);
  const porNom = useMemo(() => new Map(prods.map((p) => [norm(p.nombre), p])), [prods]);

  // Candidatos por palabras del nombre (sin contar la fila misma).
  const candidatos = useMemo(() => {
    const mapa: Record<number, Prod[]> = {};
    for (const f of filas) {
      if (f.match !== "no" || f.ignorar) continue;
      const tokens = (norm(f.nombre) + " " + norm(f.codigo)).split(" ").filter((t) => t.length > 3);
      const hits: Prod[] = [];
      for (const t of tokens) {
        for (const p of prods) {
          if (hits.length >= 3) break;
          const np = norm(p.nombre);
          if (np.includes(t) && np !== norm(f.nombre) && !hits.some((h) => h.id_producto === p.id_producto)) hits.push(p);
        }
      }
      mapa[f.linea] = hits;
    }
    return mapa;
  }, [filas, prods]);

  async function leerArchivo(f: File) {
    setMsg("");
    const texto = await f.text();
    const primera = texto.split(/\r?\n/).find((l) => l.trim().length > 0) ?? "";
    const delim = primera.includes("\t") ? "\t" : primera.includes(";") ? ";" : ",";
    const matriz = csv(texto, delim).filter((l) => l.some((c) => c.trim() !== ""));
    const idxHead = matriz.findIndex((l) => l.some((c) => norm(c) === "idproducto"));
    if (idxHead < 0) { setMsg("No encontré la columna IdProducto. Revisá el archivo."); return; }
    const head = matriz[idxHead].map((c) => norm(c));
    const col = (nombres: string[]) => head.findIndex((h) => nombres.some((n) => h === n || h.startsWith(n)));
    const cId = col(["idproducto"]), cNom = col(["producto"]), cIng = col(["ingresos"]), cVenc = col(["vencimiento"]),
      cStock = col(["stock"]), cCat = col(["categoria"]), cEan = col(["codigobarra"]), cCosto = col(["costoneto"]);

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
        categoria: cCat >= 0 ? (l[cCat] || "").trim() : "",
        ean: cEan >= 0 ? (l[cEan] || "").trim() : "",
        costo: cCosto >= 0 ? num(l[cCosto]) : 0,
        ingresos: cIng >= 0 ? num(l[cIng]) : 0,
        stock: cStock >= 0 && String(l[cStock] ?? "").trim() !== "" ? num(l[cStock]) : null,
        vencimiento: cVenc >= 0 ? fecha(l[cVenc]) : null,
        id_producto: p?.id_producto ?? null,
        match: pCod ? "codigo" : pNom ? "nombre" : "no",
      });
    }
    setFilas(out);
    setMsg(`${out.length} filas leídas · ${out.filter((x) => x.id_producto).length} con producto · ${out.filter((x) => !x.id_producto).length} para resolver`);
  }

  function vincular(f: Fila, p: Prod) {
    setFilas((xs) => xs.map((x) => (x.linea === f.linea ? { ...x, id_producto: p.id_producto, match: "nombre" } : x)));
  }

  async function crearProducto(f: Fila) {
    setMsg("");
    const payload = {
      producto: {
        codigo_interno: codNuevo(),
        nombre: f.nombre, categoria: f.categoria || "ARTÍCULOS", tiene_iva: true, iva_pct: 21,
        // El costo del historial se carga como COSTO BASE (limpio); el servidor calcula el Total Y en precios.costo_unitario.
        costo_base: f.costo && f.costo > 0 ? f.costo : null,
        codigo_ean: /^\d{6,14}$/.test(f.ean) ? f.ean : null,
        stock_actual: Math.max(0, Math.round(f.stock ?? 0)),
      },
      precios: { costo_unitario: f.costo || 0, precio_publico: 0, precio_reventa: 0 },
    };
    const res = await fetch("/api/stock/nuevo", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return setMsg(`${f.nombre}: ${data.error ?? "No se pudo crear"}`);
    setFilas((xs) => xs.map((x) => (x.linea === f.linea ? { ...x, id_producto: data.id_producto, match: "nombre" } : x)));
    setProds((ps) => [...ps, { id_producto: data.id_producto, codigo_interno: payload.producto.codigo_interno, nombre: f.nombre }]);
    setMsg(`Creado: ${f.nombre}`);
  }

  function ignorar(f: Fila) {
    setFilas((xs) => xs.map((x) => (x.linea === f.linea ? { ...x, ignorar: !x.ignorar } : x)));
  }

  async function importar() {
    const conProducto = filas.filter((f) => f.id_producto && !f.ignorar);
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

  const visibles = filas.filter((f) => {
    if (!soloResolver) return true;
    return f.match === "no" && !f.ignorar;
  });
  const pendientes = filas.filter((f) => f.match === "no" && !f.ignorar).length;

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
          <button onClick={importar} disabled={busy || filas.length === 0} className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-fg disabled:opacity-40">
            {busy ? "Importando…" : "Importar"}
          </button>
        </div>
      </div>

      {msg && <p className="text-sm font-semibold">{msg}</p>}

      {filas.length > 0 && (
        <>
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <label className="flex items-center gap-2"><input type="checkbox" checked={soloResolver} onChange={(e) => setSoloResolver(e.target.checked)} /> Resolver sin match ({pendientes})</label>
            <span className="text-muted">{visibles.length} filas en pantalla · {filas.length} leídas</span>
          </div>
          <div className="max-h-[560px] overflow-auto rounded-lg border border-line">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-hover">
                <tr>
                  <th className="p-2 text-left text-xs text-muted">Línea</th>
                  <th className="p-2 text-left text-xs text-muted">Producto (planilla)</th>
                  <th className="p-2 text-right text-xs text-muted">Ingresos</th>
                  <th className="p-2 text-left text-xs text-muted">Match</th>
                  <th className="p-2 text-left text-xs text-muted">Resolver</th>
                </tr>
              </thead>
              <tbody>
                {visibles.slice(0, 250).map((f) => {
                  const cand = candidatos[f.linea] ?? [];
                  const busqueda = buscas[f.linea] ?? "";
                  const encontrados = busqueda.trim().length > 2
                    ? prods.filter((p) => norm(p.nombre).includes(norm(busqueda))).slice(0, 5)
                    : [];
                  const vinculada = !!f.id_producto;
                  return (
                    <tr key={f.linea} className={"border-t border-line" + (f.ignorar ? " opacity-40" : "")}>
                      <td className="p-2 font-mono text-xs">{f.linea}</td>
                      <td className="p-2">
                        <p className="font-medium">{f.nombre}</p>
                        <p className="text-xs text-muted">{f.codigo || "—"}{f.categoria ? ` · ${f.categoria}` : ""}{f.costo ? ` · costo ${f.costo.toLocaleString("es-AR")}` : ""}</p>
                      </td>
                      <td className="p-2 text-right font-mono">{f.ingresos.toLocaleString("es-AR")}</td>
                      <td className="p-2">
                        {f.match === "codigo" ? <span className="text-neutral-600">código</span>
                          : f.match === "nombre" ? <span className="text-accent">nombre</span>
                          : f.ignorar ? <span className="text-muted">ignorado</span>
                          : <span className="text-neutral-600">sin match</span>}
                      </td>
                      <td className="p-2">
                        {vinculada ? (
                          <span className="text-neutral-600">→ {prods.find((p) => p.id_producto === f.id_producto)?.nombre}</span>
                        ) : f.match === "no" && !f.ignorar ? (
                          <div className="space-y-1">
                            {cand.length > 0 && (
                              <div className="flex flex-wrap gap-1">
                                {cand.map((p) => (
                                  <button key={p.id_producto} onClick={() => vincular(f, p)} title="Vincular a este producto"
                                    className="rounded border border-line px-2 py-0.5 text-xs hover:bg-hover">
                                    {p.nombre.slice(0, 34)}
                                  </button>
                                ))}
                              </div>
                            )}
                            <input
                              value={busqueda}
                              onChange={(e) => setBuscas((b) => ({ ...b, [f.linea]: e.target.value }))}
                              placeholder="Buscar producto…"
                              className="w-48 rounded border border-line bg-panel px-2 py-0.5 text-xs"
                            />
                            <div className="flex flex-wrap gap-1">
                              {encontrados.map((p) => (
                                <button key={p.id_producto} onClick={() => vincular(f, p)} title="Vincular a este producto"
                                  className="rounded border border-line px-2 py-0.5 text-xs hover:bg-hover">
                                  {p.nombre.slice(0, 34)}
                                </button>
                              ))}
                            </div>
                            <div className="flex gap-1">
                              <button onClick={() => crearProducto(f)} className="rounded border border-line px-2 py-0.5 text-xs hover:bg-hover">Crear producto</button>
                              <button onClick={() => ignorar(f)} className="rounded border border-line px-2 py-0.5 text-xs hover:bg-hover">Ignorar</button>
                            </div>
                          </div>
                        ) : (
                          <span className="text-muted">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {visibles.length > 250 && <p className="text-xs text-muted">Mostrando 250 de {visibles.length}. El import toma todas.</p>}
        </>
      )}
    </div>
  );
}
