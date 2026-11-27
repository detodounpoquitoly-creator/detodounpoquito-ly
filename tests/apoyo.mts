// Apoyo para las pruebas de integración simuladas: esquema real, cliente Supabase falso y reporte.
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import type { SupabaseClient } from "@supabase/supabase-js";

export const REPO = fileURLToPath(new URL("..", import.meta.url)).replace(/[\\/]$/, "");

// --- Esquema real: columnas por tabla y parámetros por función ---
const sql = readFileSync(`${REPO}/supabase/schema/schema.sql`, "utf8").replace(/\r\n/g, "\n");
export const columnas = new Map<string, Set<string>>();
for (const m of sql.matchAll(/CREATE TABLE public\.(\w+) \(\n([\s\S]*?)\n\);/g)) {
  columnas.set(m[1], new Set(m[2].split("\n").map((l) => l.trim()).filter((l) => !l.startsWith("CONSTRAINT")).map((l) => l.split(" ")[0])));
}
// Tablas y columnas que agregan migraciones del repo todavía no reflejadas en schema.sql.
export const pendientesMigracion = new Set<string>();
for (const f of readdirSync(`${REPO}/supabase/migrations`).filter((x) => x.endsWith(".sql"))) {
  const m = readFileSync(`${REPO}/supabase/migrations/${f}`, "utf8").replace(/\r\n/g, "\n");
  for (const t of m.matchAll(/create table if not exists public\.(\w+) \(\n([\s\S]*?)\n\);/gi)) {
    if (columnas.has(t[1])) continue;
    columnas.set(t[1], new Set(t[2].split("\n").map((l) => l.trim()).filter((l) => l && !/^(CONSTRAINT|CHECK|UNIQUE|PRIMARY|FOREIGN)\b/i.test(l)).map((l) => l.split(" ")[0])));
    pendientesMigracion.add(`tabla ${t[1]} (${f})`);
  }
  for (const a of m.matchAll(/alter table public\.(\w+)\s+add column if not exists (\w+)/gi)) {
    if (!columnas.get(a[1])?.has(a[2])) { columnas.get(a[1])?.add(a[2]); pendientesMigracion.add(`${a[1]}.${a[2]} (${f})`); }
  }
}
export const params = new Map<string, Set<string>[]>();
for (const m of sql.matchAll(/CREATE OR REPLACE FUNCTION public\.(\w+)\(([^)]*)\)/g)) {
  const p = new Set(m[2].split(",").map((s) => s.trim().split(" ")[0]).filter(Boolean));
  params.set(m[1], [...(params.get(m[1]) ?? []), p]);
}
// Firmas de funciones que agregan las migraciones del repo y todavía no están en schema.sql (p. ej. resolver_comprobante con p_costo).
for (const f of readdirSync(`${REPO}/supabase/migrations`).filter((x) => x.endsWith(".sql"))) {
  const m2 = readFileSync(`${REPO}/supabase/migrations/${f}`, "utf8").replace(/\r\n/g, "\n");
  for (const m of m2.matchAll(/create or replace function public\.(\w+)\(([^)]*)\)/gi)) {
    const p = new Set(m[2].split(",").map((s) => s.trim().split(/\s+/)[0]).filter(Boolean));
    const ya = (params.get(m[1]) ?? []).some((q) => q.size === p.size && [...p].every((x) => q.has(x)));
    if (!ya) params.set(m[1], [...(params.get(m[1]) ?? []), p]);
  }
}

// --- Cliente falso: registra todo y responde según el escenario ---
export type Llamada = {
  tipo: "from" | "rpc"; nombre: string; op?: string; cols?: string; datos?: unknown;
  filtros: [string, string, unknown][]; args?: Record<string, unknown>; opciones?: Record<string, unknown>;
};
export type Responder = (l: Llamada) => { data: unknown; error: null | { message: string; code?: string } };

export function clienteFalso(responder: Responder) {
  const log: Llamada[] = [];
  const builder = (l: Llamada) => {
    const filtro = (op: string) => (c: string, v: unknown) => { l.filtros.push([op, c, v]); return b; };
    const b: Record<string, unknown> = {
      select(cols = "*") { if (!l.op) l.op = "select"; l.cols = cols; return b; },
      insert(d: unknown) { l.op = "insert"; l.datos = d; return b; },
      upsert(d: unknown, o?: Record<string, unknown>) { l.op = "upsert"; l.datos = d; l.opciones = o; return b; },
      update(d: unknown) { l.op = "update"; l.datos = d; return b; },
      delete() { l.op = "delete"; return b; },
      eq: filtro("eq"), in: filtro("in"), is: filtro("is"), ilike: filtro("ilike"),
      not(c: string, _o: string, v: unknown) { l.filtros.push(["not", c, v]); return b; },
      limit() { return b; }, range() { return b; }, order() { return b; }, maybeSingle() { return b; }, single() { return b; },
      then(ok: (r: unknown) => unknown, ko: (e: unknown) => unknown) { log.push(l); return Promise.resolve(responder(l)).then(ok, ko); },
    };
    return b;
  };
  const sb = {
    from: (t: string) => builder({ tipo: "from", nombre: t, filtros: [] }),
    rpc: (n: string, args?: Record<string, unknown>) => { const l: Llamada = { tipo: "rpc", nombre: n, filtros: [], args }; log.push(l); return Promise.resolve(responder(l)); },
  };
  return { sb: sb as unknown as SupabaseClient, log };
}

// Separa un select de PostgREST por comas de primer nivel ("a, b, rel!inner(c, d)").
function partesSelect(s: string) {
  const out: string[] = []; let prof = 0, cur = "";
  for (const ch of s) {
    if (ch === "(") prof++;
    if (ch === ")") prof--;
    if (ch === "," && prof === 0) { out.push(cur.trim()); cur = ""; } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

function columnasDeSelect(tabla: string, sel: string): [string, string][] {
  return partesSelect(sel).flatMap((p): [string, string][] => {
    const rel = p.match(/^(?:\w+:)?(\w+)(?:![\w]+)?\s*\(([\s\S]*)\)$/); // relación embebida
    if (rel) return [[rel[1], "*"], ...columnasDeSelect(rel[1], rel[2])];
    const c = p.replace(/^\w+:/, "").trim();
    return c === "*" ? [] : [[tabla, c]];
  });
}

// Comprueba contra el esquema cada llamada registrada.
export function validarContraEsquema(log: Llamada[]) {
  for (const l of log) {
    if (l.tipo === "rpc") {
      const firmas = params.get(l.nombre);
      assert.ok(firmas, `RPC inexistente en el esquema: ${l.nombre}`);
      const usados = Object.keys(l.args ?? {});
      assert.ok(firmas!.find((f) => usados.every((u) => f.has(u))), `${l.nombre}: parámetros ${usados} no coinciden con ninguna firma`);
      if (l.nombre === "resolver_comprobante") assert.ok(usados.includes("p_cta_cte") && usados.includes("p_stock"), "resolver_comprobante sin p_cta_cte/p_stock es ambiguo entre sobrecargas");
      continue;
    }
    assert.ok(columnas.has(l.nombre), `Tabla inexistente en el esquema: ${l.nombre}`);
    const pares: [string, string][] = [
      ...(l.cols ? columnasDeSelect(l.nombre, l.cols) : []),
      ...l.filtros.map((f): [string, string] => (f[1].includes(".") ? (f[1].split(".") as [string, string]) : [l.nombre, f[1]])),
      ...(l.datos ? (Array.isArray(l.datos) ? l.datos : [l.datos]).flatMap((r) => Object.keys(r as object).map((c): [string, string] => [l.nombre, c])) : []),
      ...String(l.opciones?.onConflict ?? "").split(",").filter(Boolean).map((c): [string, string] => [l.nombre, c.trim()]),
    ];
    for (const [t, c] of pares) {
      assert.ok(columnas.has(t), `Tabla inexistente en el esquema: ${t}`);
      if (c !== "*") assert.ok(columnas.get(t)!.has(c), `${t}.${c} no existe en el esquema`);
    }
  }
}

// --- Reporte ---
const resultados: [string, string][] = [];
export async function caso(nombre: string, fn: () => Promise<void> | void) {
  try { await fn(); resultados.push(["OK", nombre]); } catch (e) { resultados.push(["FALLA", `${nombre}: ${(e as Error).message}`]); }
}
export function informar() {
  if (pendientesMigracion.size) console.log(`AVISO columnas validadas contra migraciones no reflejadas en schema.sql: ${[...pendientesMigracion].join(", ")}\n`);
  for (const [s, n] of resultados) console.log(`${s.padEnd(5)} ${n}`);
  const fallas = resultados.filter((r) => r[0] !== "OK").length;
  console.log(`\n${resultados.length - fallas}/${resultados.length} casos OK`);
  if (fallas) process.exitCode = 1;
}
