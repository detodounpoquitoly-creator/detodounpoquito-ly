"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { CATALOGOS, TABLAS, type Tabla } from "@/lib/vistas-columnas";

const NOMBRES: Record<Tabla, string> = {
  producto: "Producto",
  ingresos: "Ingresos",
  lista: "Lista",
};

export default function ArmadorVistas() {
  const [tabla, setTabla] = useState<Tabla>("producto");
  const [activas, setActivas] = useState<string[]>([]);
  const [cargando, setCargando] = useState(true);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    let vivo = true;
    setCargando(true);
    fetch(`/api/admin/vistas-columnas?tabla=${tabla}`)
      .then((r) => r.json())
      .then((j) => { if (vivo) { setActivas(j.columnas ?? []); setCargando(false); } })
      .catch(() => { if (vivo) { setMsg("No se pudo leer la configuración."); setCargando(false); } });
    return () => { vivo = false; };
  }, [tabla]);

  const defs = CATALOGOS[tabla];
  const porKey = useMemo(() => new Map(defs.map((d) => [d.key, d])), [defs]);

  function toggle(key: string) {
    setMsg("");
    setActivas((xs) => xs.includes(key) ? xs.filter((k) => k !== key) : [...xs, key]);
  }
  function mover(key: string, delta: number) {
    setMsg("");
    setActivas((xs) => {
      const i = xs.indexOf(key);
      const j = i + delta;
      if (i < 0 || j < 0 || j >= xs.length) return xs;
      const n = [...xs];
      [n[i], n[j]] = [n[j], n[i]];
      return n;
    });
  }

  async function guardar() {
    setMsg("Guardando…");
    const r = await fetch("/api/admin/vistas-columnas", {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tabla, columnas: activas }),
    });
    const j = await r.json().catch(() => ({}));
    setMsg(r.ok ? `Guardado: ${activas.length} columnas activas en ${NOMBRES[tabla]}.` : (j.error ?? "No se pudo guardar"));
  }

  async function apagarTodo() {
    setMsg(""); setActivas([]);
    const r = await fetch("/api/admin/vistas-columnas", {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tabla, columnas: [] }),
    });
    setMsg(r.ok ? "Todo apagado y guardado." : "No se pudo guardar");
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold">Armador de vistas</h1>
          <p className="mt-1 text-sm text-muted">
            Elegí qué columnas se ven en cada tabla y en qué orden. Todo arranca apagado: habilitá solo lo que uses.
          </p>
        </div>
        <Link href="/panel/laboratorio" className="text-sm underline">← Laboratorio</Link>
        {tabla === "producto" && <Link href="/panel/vistas/producto" className="text-sm font-semibold underline">Ver vista Producto →</Link>}
      </div>

      <nav className="flex flex-wrap gap-2">
        {TABLAS.map((t) => (
          <button key={t} onClick={() => setTabla(t)}
            className={`rounded-md px-3 py-1.5 text-sm ${tabla === t ? "bg-accent font-semibold text-accent-fg" : "border border-line bg-panel hover:bg-hover"}`}>
            {NOMBRES[t]} <span className="opacity-60">({defsCount(t)})</span>
          </button>
        ))}
      </nav>

      {msg && <p className="rounded border border-line bg-panel p-2 text-sm">{msg}</p>}

      <div className="rounded-xl border border-line bg-panel p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-semibold">{NOMBRES[tabla]} · {activas.length} de {defs.length} columnas activas</p>
          <div className="flex gap-2">
            <button onClick={apagarTodo} className="rounded-md border border-line px-3 py-1.5 text-sm hover:bg-hover">Todo apagado</button>
            <button onClick={guardar} className="rounded-md bg-accent px-4 py-1.5 text-sm font-semibold text-accent-fg">Guardar</button>
          </div>
        </div>

        {cargando ? <p className="text-sm text-muted">Cargando…</p> : (
          <div className="grid gap-1 md:grid-cols-2 xl:grid-cols-3">
            {defs.map((d) => {
              const on = activas.includes(d.key);
              const pos = activas.indexOf(d.key);
              return (
                <div key={d.key} className={`flex items-center gap-2 rounded-lg border p-2 text-sm ${on ? "border-accent bg-hover/40" : "border-line"}`}>
                  <input type="checkbox" checked={on} onChange={() => toggle(d.key)} aria-label={d.label} />
                  <span className="min-w-0 flex-1 truncate" title={d.key}>{d.label}</span>
                  {d.grupo === "calculada" && <span className="text-[10px] text-muted">calc</span>}
                  {d.grupo === "actual" && <span className="text-[10px] text-muted">actual</span>}
                  {on && (
                    <span className="flex items-center gap-0.5">
                      <button onClick={() => mover(d.key, -1)} disabled={pos === 0} className="px-1.5 hover:text-accent disabled:opacity-30" aria-label="Subir">↑</button>
                      <span className="w-5 text-center text-xs text-muted">{pos + 1}</span>
                      <button onClick={() => mover(d.key, 1)} disabled={pos === activas.length - 1} className="px-1.5 hover:text-accent disabled:opacity-30" aria-label="Bajar">↓</button>
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <div className="mt-4 rounded-lg bg-hover/40 p-3">
          <p className="text-xs font-semibold text-muted">Vista previa del orden</p>
          <p className="mt-1 break-words font-mono text-xs">
            {activas.length ? activas.map((k) => porKey.get(k)?.label ?? k).join(" · ") : "— ninguna columna activa —"}
          </p>
          {activas.length > 0 && (
            <div className="mt-3 overflow-x-auto rounded border border-line bg-panel">
              <table className="w-full text-[11px]">
                <thead className="bg-hover/60">
                  <tr>{activas.map((k) => <th key={k} className="whitespace-nowrap p-1.5 text-left font-semibold text-muted">{porKey.get(k)?.label ?? k}</th>)}</tr>
                </thead>
                <tbody>
                  <tr className="border-t border-line">{activas.map((k) => <td key={k} className="whitespace-nowrap p-1.5 font-mono text-muted">valor</td>)}</tr>
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function defsCount(t: Tabla) {
  return CATALOGOS[t].length;
}
