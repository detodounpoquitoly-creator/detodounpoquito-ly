"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CATALOGOS, TABLAS, type ColumnaConfig, type Tabla, type Visibilidad } from "@/lib/vistas-columnas";

const NOMBRES: Record<Tabla, string> = { producto: "Producto", ingresos: "Ingresos", lista: "Lista", proveedor: "Proveedor", comprobantes: "Comprobantes", tienda: "Tienda · Secciones", panel: "Panel · Menú" };

export default function ArmadorVistas() {
  const router = useRouter();
  const [tabla, setTabla] = useState<Tabla>("producto");
  const [activas, setActivas] = useState<ColumnaConfig[]>([]);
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
    setActivas((xs) => xs.some((c) => c.key === key)
      ? xs.filter((c) => c.key !== key)
      : [...xs, { key, editable: false, visibilidad: "ambas" }]);
  }
  function cambiar(key: string, campo: "editable" | "visibilidad", valor: boolean | Visibilidad) {
    setMsg("");
    setActivas((xs) => xs.map((c) => c.key === key ? { ...c, [campo]: valor } : c));
  }
  function mover(key: string, delta: number) {
    setMsg("");
    setActivas((xs) => {
      const i = xs.findIndex((c) => c.key === key);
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
    setMsg(r.ok
      ? `Guardado: ${activas.length} columnas (${activas.filter((c) => c.editable).length} editables) en ${NOMBRES[tabla]}.`
      : (j.error ?? "No se pudo guardar"));
    // El menú/layout se cachea al navegar: refrescar el server para que se vea al instante.
    if (r.ok && tabla === "panel") router.refresh();
  }

  async function apagarTodo() {
    setMsg(""); setActivas([]);
    const r = await fetch("/api/admin/vistas-columnas", {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tabla, columnas: [] }),
    });
    setMsg(r.ok ? "Todo apagado y guardado." : "No se pudo guardar");
    if (r.ok && tabla === "panel") router.refresh();
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold">Armador de vistas</h1>
          <p className="mt-1 text-sm text-muted">
            Elegí qué columnas se ven, si se pueden editar y quién las ve. Todo arranca apagado.
          </p>
        </div>
        <span className="flex gap-4">
          <Link href="/panel/laboratorio" className="text-sm underline">← Laboratorio</Link>
          {tabla === "producto" && <Link href="/panel/vistas/producto" className="text-sm font-semibold underline">Ver vista Producto →</Link>}
          {tabla === "ingresos" && <Link href="/panel/vistas/ingresos" className="text-sm font-semibold underline">Ver vista Ingresos →</Link>}
          {tabla === "lista" && <Link href="/panel/vistas/lista" className="text-sm font-semibold underline">Ver vista Lista →</Link>}
          {tabla === "proveedor" && <Link href="/panel/vistas/proveedor" className="text-sm font-semibold underline">Ver vista Proveedor →</Link>}
          {tabla === "comprobantes" && <Link href="/panel/vistas/comprobantes" className="text-sm font-semibold underline">Ver vista Comprobantes →</Link>}
          {tabla === "tienda" && <Link href="/" className="text-sm font-semibold underline">Ver tienda →</Link>}
          {tabla === "panel" && <Link href="/panel" className="text-sm font-semibold underline">Ver panel →</Link>}
        </span>
      </div>

      <nav className="flex flex-wrap gap-2">
        {TABLAS.map((t) => (
          <button key={t} onClick={() => setTabla(t)}
            className={`rounded-md px-3 py-1.5 text-sm ${tabla === t ? "bg-accent font-semibold text-accent-fg" : "border border-line bg-panel hover:bg-hover"}`}>
            {NOMBRES[t]} <span className="opacity-60">({CATALOGOS[t].length})</span>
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
              const cfg = activas.find((c) => c.key === d.key);
              const on = !!cfg;
              const pos = activas.findIndex((c) => c.key === d.key);
              return (
                <div key={d.key} className={`flex flex-wrap items-center gap-2 rounded-lg border p-2 text-sm ${on ? "border-accent bg-hover/40" : "border-line"}`}>
                  <input type="checkbox" checked={on} onChange={() => toggle(d.key)} aria-label={d.label} />
                  <span className="min-w-0 flex-1 truncate" title={d.key}>{d.label}</span>
                  {on && <>
                    <label className="flex items-center gap-1 text-xs" title="Editable en la vista">
                      <input type="checkbox" checked={cfg!.editable} onChange={(e) => cambiar(d.key, "editable", e.target.checked)} /> Editable
                    </label>
                    <select value={cfg!.visibilidad} onChange={(e) => cambiar(d.key, "visibilidad", e.target.value as Visibilidad)}
                      className="rounded border border-line bg-panel px-1 py-0.5 text-xs" aria-label={`Visibilidad de ${d.label}`}>
                      <option value="ambas">Pública</option>
                      <option value="privada">Solo admin</option>
                    </select>
                    <span className="flex items-center gap-0.5">
                      <button onClick={() => mover(d.key, -1)} disabled={pos === 0} className="px-1 hover:text-accent disabled:opacity-30" aria-label="Subir">↑</button>
                      <span className="w-5 text-center text-xs text-muted">{pos + 1}</span>
                      <button onClick={() => mover(d.key, 1)} disabled={pos === activas.length - 1} className="px-1 hover:text-accent disabled:opacity-30" aria-label="Bajar">↓</button>
                    </span>
                  </>}
                </div>
              );
            })}
          </div>
        )}

        <div className="mt-4 rounded-lg bg-hover/40 p-3">
          <p className="text-xs font-semibold text-muted">Vista previa del orden</p>
          <p className="mt-1 break-words font-mono text-xs">
            {activas.length
              ? activas.map((c) => `${porKey.get(c.key)?.label ?? c.key}${c.editable ? " ✎" : ""}${c.visibilidad === "privada" ? " 🔒" : ""}`).join(" · ")
              : "— ninguna columna activa —"}
          </p>
          {activas.length > 0 && (
            <div className="mt-3 overflow-x-auto rounded border border-line bg-panel">
              <table className="w-full text-[11px]">
                <thead className="bg-hover/60"><tr>
                  {activas.map((c) => <th key={c.key} className="whitespace-nowrap p-1.5 text-left font-semibold text-muted">{porKey.get(c.key)?.label ?? c.key}</th>)}
                </tr></thead>
                <tbody><tr className="border-t border-line">
                  {activas.map((c) => <td key={c.key} className="whitespace-nowrap p-1.5 font-mono text-muted">{c.editable ? "[editar]" : "valor"}</td>)}
                </tr></tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
