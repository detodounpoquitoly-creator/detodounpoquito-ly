"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { supabaseBrowser } from "@/lib/supabase/client";
import { CATALOGOS, type ColumnaConfig } from "@/lib/vistas-columnas";
import { useColumnas } from "@/lib/use-columnas";

type Prov = Record<string, unknown>;
type Regla = { tipo_comprobante: string; accion_cta_cte: string | null; accion_stock: string | null; accion_costo: string | null };
const money = (v: number) => v.toLocaleString("es-AR", { style: "currency", currency: "ARS" });
const fh = (v: unknown) => v ? new Date(String(v)).toLocaleString("es-AR") : "—";
const f = (v: unknown) => v ? new Date(String(v)).toLocaleDateString("es-AR") : "—";

export default function ProveedorVista({ rol }: { rol: string }) {
  const { columnas, cargando: cargandoCols } = useColumnas("proveedor");
  const cols = columnas.filter((c) => c.visibilidad !== "privada" || rol === "administrador");
  const defs = useMemo(() => new Map(CATALOGOS.proveedor.map((d) => [d.key, d])), []);
  const [filas, setFilas] = useState<Prov[]>([]);
  const [cargando, setCargando] = useState(true);
  const [msg, setMsg] = useState("");
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<number | null>(null);
  const [reglas, setReglas] = useState<Regla[]>([]);
  const [productos, setProductos] = useState<{ id_producto: number; nombre: string }[]>([]);
  const [vinculados, setVinculados] = useState<Set<number>>(new Set());
  const [filtroProd, setFiltroProd] = useState("");

  async function cargar() {
    const sb = supabaseBrowser();
    const [p, c] = await Promise.all([
      sb.from("proveedores").select("*").order("razon_social").limit(1000),
      sb.from("cuentas_proveedor").select("*"),
    ]);
    const saldo = new Map((c.data ?? []).map((x) => [Number(x.id_proveedor), x]));
    setFilas((p.data ?? []).map((x) => {
      const cc = saldo.get(Number(x.id_proveedor));
      return { ...x, _saldo: Number(cc?.saldo_deuda ?? 0), _fecha_saldo: cc?.fecha_actualizacion ?? null };
    }));
    setCargando(false);
  }
  useEffect(() => { cargar(); }, []);

  async function abrirDetalle(id: number) {
    setSel(id); setMsg("");
    const sb = supabaseBrowser();
    const [r, a, pr] = await Promise.all([
      sb.from("regla_impacto_proveedor").select("tipo_comprobante,accion_cta_cte,accion_stock,accion_costo").eq("id_proveedor", id).order("tipo_comprobante"),
      sb.from("alias_producto_proveedor").select("id_producto").eq("id_proveedor", id),
      sb.from("productos").select("id_producto,nombre").eq("estado", "ACTIVO").order("nombre").limit(3000),
    ]);
    setReglas((r.data ?? []) as Regla[]);
    setVinculados(new Set((a.data ?? []).map((x) => Number(x.id_producto))));
    setProductos((pr.data ?? []) as { id_producto: number; nombre: string }[]);
  }

  async function guardarCelda(x: Prov, cfg: ColumnaConfig, valor: string | boolean) {
    const campos: Record<string, string> = {
      proveedor: "razon_social", cuit: "cuit", telefono: "telefono", celular: "celular",
      mail: "email", contacto: "contacto", nota: "nota", estado: "estado",
    };
    const campo = campos[cfg.key];
    if (!campo) return;
    const { data: { user } } = await supabaseBrowser().auth.getUser();
    const { error } = await supabaseBrowser().from("proveedores").update({
      [campo]: valor,
      fecha_modificacion: new Date().toISOString(),
      usuario_modificacion: user?.email ?? user?.id ?? "panel",
    }).eq("id_proveedor", Number(x.id_proveedor));
    setMsg(error ? error.message : "Guardado");
    if (!error) cargar();
  }

  async function guardarEfecto(r: Regla, campo: "accion_cta_cte" | "accion_stock" | "accion_costo", valor: string) {
    const actual: Regla = { ...r, [campo]: valor };
    const res = await fetch("/api/revision/accion", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id_proveedor: sel, tipo_comprobante: actual.tipo_comprobante,
        accion_cta_cte: actual.accion_cta_cte ?? "sin_accion",
        accion_stock: actual.accion_stock ?? "sin_accion",
        accion_costo: actual.accion_costo ?? "sin_accion",
        motivo: "Efecto cargado desde vista Proveedor",
      }),
    });
    const j = await res.json().catch(() => ({}));
    setMsg(res.ok ? `Efecto de ${actual.tipo_comprobante} guardado.` : (j.error ?? "No se pudo guardar"));
    if (res.ok && sel) abrirDetalle(sel);
  }

  async function toggleProducto(id_producto: number, nombre: string) {
    if (sel == null) return;
    const sb = supabaseBrowser();
    const { data: { user } } = await sb.auth.getUser();
    if (vinculados.has(id_producto)) {
      const { error } = await sb.from("alias_producto_proveedor").delete()
        .eq("id_proveedor", sel).eq("id_producto", id_producto);
      if (error) setMsg(error.message); else setVinculados((s) => { const n = new Set(s); n.delete(id_producto); return n; });
    } else {
      const { error } = await sb.from("alias_producto_proveedor").insert({
        id_proveedor: sel, id_producto, descripcion_original: nombre,
        usuario_responsable: user?.email ?? user?.id ?? "panel",
      });
      if (error) setMsg(error.message); else setVinculados((s) => new Set(s).add(id_producto));
    }
  }

  function celda(x: Prov, key: string): React.ReactNode {
    switch (key) {
      case "id_proveedor": return Number(x.id_proveedor);
      case "proveedor": return String(x.razon_social ?? "");
      case "cuit": return String(x.cuit ?? "—");
      case "telefono": return String(x.telefono ?? "—");
      case "celular": return String(x.celular ?? "—");
      case "mail": return String(x.email ?? "—");
      case "contacto": return String(x.contacto ?? "—");
      case "nota": return <span className="block max-w-48 truncate" title={String(x.nota ?? "")}>{String(x.nota ?? "") || "—"}</span>;
      case "alta": return f(x.fecha_creacion);
      case "estado": return String(x.estado ?? "—");
      case "saldo": return money(Number(x._saldo));
      case "fecha": return fh(x._fecha_saldo);
      case "modificacion": return fh(x.fecha_modificacion);
      case "usuario": return String(x.usuario_modificacion ?? "—");
      default: return "—";
    }
  }

  // Columna → campo real de la fila (para mostrar el valor a editar tal cual está guardado).
  const RAW: Record<string, string> = {
    proveedor: "razon_social", cuit: "cuit", telefono: "telefono", celular: "celular",
    mail: "email", contacto: "contacto", nota: "nota", estado: "estado",
  };
  const EDITABLE: Record<string, string> = {
    proveedor: "razon_social", cuit: "cuit", telefono: "telefono", celular: "celular",
    mail: "email", contacto: "contacto", nota: "nota", estado: "estado",
  };
  const visibles = filas.filter((x) => !q || String(x.razon_social ?? "").toLowerCase().includes(q.toLowerCase()) || String(x.cuit ?? "").includes(q));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold">Proveedor · vista nueva</h1>
          <p className="text-sm text-muted">Columnas, efectos y productos según el armador del Laboratorio.</p>
        </div>
        <Link href="/panel/laboratorio/vistas" className="text-sm underline">Armar columnas →</Link>
      </div>
      {msg && <p className="rounded border border-line bg-panel p-2 text-sm">{msg}</p>}
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar proveedor o CUIT…"
        className="w-full max-w-sm rounded-md border border-line bg-panel px-3 py-2 text-sm" />
      {cargandoCols || cargando ? <p className="text-sm text-muted">Cargando…</p>
      : cols.length === 0 ? (
        <div className="rounded-xl border border-line bg-panel p-6 text-sm text-muted">
          No hay columnas activas. Elegilas en el <Link href="/panel/laboratorio/vistas" className="underline">armador de vistas</Link> y Guardá.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-line bg-panel">
          <table className="w-full text-xs">
            <thead className="bg-hover/60"><tr>
              {cols.map((c) => <th key={c.key} className="whitespace-nowrap p-2 text-left font-semibold text-muted">{defs.get(c.key)?.label ?? c.key}</th>)}
              <th className="p-2"></th>
            </tr></thead>
            <tbody>
              {visibles.map((x) => (
                <tr key={Number(x.id_proveedor)} className={`border-t border-line hover:bg-hover/30 ${sel === Number(x.id_proveedor) ? "bg-hover/60" : ""}`}>
                  {cols.map((c) => <td key={c.key} className="whitespace-nowrap p-2 font-mono">
                    {c.editable && EDITABLE[c.key] ? (
                      c.key === "estado" ? (
                        <select defaultValue={String(x.estado ?? "")} onChange={(e) => guardarCelda(x, c, e.target.value)} className="rounded border border-line bg-panel px-1 py-0.5 text-xs">
                          <option value="activo">Activo</option><option value="inactivo">Inactivo</option>
                        </select>
                      ) : (
                        // Valor real del campo (no el texto de la celda de solo lectura) y solo se guarda si cambió.
                        <input key={`${Number(x.id_proveedor)}-${c.key}-${String(x[RAW[c.key]] ?? "")}`} defaultValue={String(x[RAW[c.key]] ?? "")}
                          onBlur={(e) => { if (e.target.value !== String(x[RAW[c.key]] ?? "")) guardarCelda(x, c, e.target.value); }}
                          onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
                          className="w-32 rounded border border-line bg-panel px-1 py-0.5 text-xs" />
                      )
                    ) : celda(x, c.key)}
                  </td>)}
                  <td className="p-2"><button className="underline" onClick={() => abrirDetalle(Number(x.id_proveedor))}>Tipos y efectos · Productos</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {sel != null && (
        <section className="space-y-4 rounded-xl border border-line bg-panel p-4">
          <h2 className="text-sm font-semibold">Comprobantes · Tipos y Efectos — proveedor {sel}</h2>
          {reglas.length === 0 ? <p className="text-sm text-muted">Sin tipos configurados.</p> : (
            <table className="w-full text-xs">
              <thead className="bg-hover/60"><tr><th className="p-2 text-left">Tipo</th><th className="p-2 text-left">Cuenta</th><th className="p-2 text-left">Stock</th><th className="p-2 text-left">Costo</th></tr></thead>
              <tbody>{reglas.map((r) => (
                <tr key={r.tipo_comprobante} className="border-t border-line">
                  <td className="p-2 font-mono">{r.tipo_comprobante}</td>
                  {(["accion_cta_cte", "accion_stock", "accion_costo"] as const).map((campo) => (
                    <td key={campo} className="p-2">
                      <select value={campo === "accion_costo" && r[campo] === "resta" ? "sin_accion" : (r[campo] ?? "sin_accion")} onChange={(e) => guardarEfecto(r, campo, e.target.value)} className="rounded border border-line bg-panel px-1 py-0.5 text-xs">
                        {campo === "accion_costo"
                          ? <><option value="sin_accion">No</option><option value="suma">Sí</option></>
                          : <><option value="sin_accion">Sin acción</option><option value="suma">Suma</option><option value="resta">Resta</option></>}
                      </select>
                    </td>
                  ))}
                </tr>
              ))}</tbody>
            </table>
          )}

          <h2 className="text-sm font-semibold">Seleccionar productos (check)</h2>
          <input value={filtroProd} onChange={(e) => setFiltroProd(e.target.value)} placeholder="Filtrar productos…" className="w-full max-w-sm rounded border border-line bg-panel px-3 py-2 text-sm" />
          <p className="text-xs text-muted">{vinculados.size} de {productos.length} productos marcados</p>
          <div className="max-h-72 overflow-auto rounded border border-line">
            {productos.filter((p) => !filtroProd || p.nombre.toLowerCase().includes(filtroProd.toLowerCase())).slice(0, 500).map((p) => (
              <label key={p.id_producto} className="flex items-center gap-2 border-b border-line px-2 py-1 text-xs">
                <input type="checkbox" checked={vinculados.has(p.id_producto)} onChange={() => toggleProducto(p.id_producto, p.nombre)} />
                <span className="truncate">{p.nombre}</span>
              </label>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
