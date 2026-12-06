"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import EditarComprobante from "@/app/panel/proveedores/editar-comprobante";
import BorrarComprobante from "@/app/panel/proveedores/borrar-comprobante";
import NuevoComprobante from "@/app/panel/proveedores/nuevo-comprobante";
import { TIPOS_COMPROBANTE, labelTipoComprobante } from "@/lib/tipos-comprobante";

// ─── Tipos ────────────────────────────────────────────────────────────────────
type TipoComp = { id: number; nombre: string; movimiento: "debe" | "haber" | "neutral"; es_custom: boolean };
type Prov = { id_proveedor: number; razon_social: string; cuit: string | null };

type Prod = { id_producto: number; nombre: string; codigo_interno: string; stock_actual: number; es_fraccion: boolean };
type ProdAlias = { id_producto: number; nombre: string; codigo_interno: string; stock_actual: number };
type Linea = { uid: number; id_producto: string; nombre_producto: string; cantidad: string; precio: string; desc: string; costo_actual: number | null; actualizar_costo: boolean };
type Comp = { id_comprobante: number; id_proveedor: number; tipo_comprobante: string; numero_comprobante: string; fecha_comprobante: string; total_comprobante: number; estado: string; imputa_cta_cte: boolean; imputa_stock: boolean; accion_cta_cte: string | null; accion_stock: string | null; proveedores: { id_proveedor: number; razon_social: string } | null };
type CostoAviso = { nombre: string; precio_anterior: number | null; precio_nuevo: number };



const sb = supabaseBrowser();
const BTN = "rounded-md border border-line px-3 py-2 text-sm font-medium hover:bg-hover";
const money = (n: number) => n.toLocaleString("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 2 });

export default function ComprobantesPage() {
  const [tipos, setTipos] = useState<TipoComp[]>([]);
  const [provs, setProvs] = useState<Prov[]>([]);
  const [comps, setComps] = useState<Comp[]>([]);
  const [filtProv, setFiltProv] = useState("");
  const [filtTipo, setFiltTipo] = useState("");
  const [msg, setMsg] = useState("");
  const [editandoComp, setEditandoComp] = useState<number | null>(null);
  const [nuevo, setNuevo] = useState(false);

  // ─── Carga inicial ───────────────────────────────────────────────────────────
  const cargar = useCallback(async () => {
    const [tRes, pRes, cRes, rRes] = await Promise.all([
      fetch("/api/admin/tipos-comprobante").then((r) => r.json()),
      sb.from("proveedores").select("id_proveedor,razon_social,cuit").ilike("estado", "activo").order("razon_social"),
      sb.from("comprobantes_compra")
        .select("id_comprobante,id_proveedor,tipo_comprobante,numero_comprobante,fecha_comprobante,total_comprobante,estado,imputa_cta_cte,imputa_stock,proveedores(id_proveedor,razon_social)")
        .order("fecha_comprobante", { ascending: false })
        .order("id_comprobante", { ascending: false })
        .limit(2000),
      sb.from("regla_impacto_proveedor").select("id_proveedor,tipo_comprobante,accion_cta_cte,accion_stock"),
    ]);
    if (Array.isArray(tRes)) setTipos(tRes as TipoComp[]);
    if (!pRes.error) setProvs((pRes.data ?? []) as Prov[]);
    // Acciones por proveedor + tipo: sin regla -> null (la grilla lo muestra como "Sin regla (a Revisión)").
    if (!cRes.error) {
      const reglas = new Map((rRes.data ?? []).map((r) => [`${r.id_proveedor}|${r.tipo_comprobante}`, r]));
      setComps(((cRes.data ?? []) as unknown as Comp[]).map((c) => {
        const r = reglas.get(`${c.id_proveedor}|${c.tipo_comprobante}`);
        return { ...c, accion_cta_cte: r?.accion_cta_cte ?? null, accion_stock: r?.accion_stock ?? null };
      }));
    }
  }, []);

  useEffect(() => { cargar(); }, [cargar]);

  // ─── Filtros lista ────────────────────────────────────────────────────────────
  const compsVisibles = useMemo(() => comps.filter((c) => {
    if (filtProv && String(c.proveedores?.id_proveedor) !== filtProv) return false;
    if (filtTipo && c.tipo_comprobante !== filtTipo) return false;
    return true;
  }), [comps, filtProv, filtTipo]);

  // Sentido de Stock/Cuenta: lo fija la regla del proveedor + tipo (accion_*). Sin regla -> null (va a Revisión).
  const sentidoAccion = (accion: string | null | undefined): "Suma" | "Resta" | null =>
    accion === "suma" ? "Suma" : accion === "resta" ? "Resta" : null;

  // Aprobar único: /aprobar → aprobar_comprobante (cuenta, stock y costo según la regla del proveedor + tipo).
  async function aprobarComp(c: Comp) {
    if (!window.confirm(`¿Aprobar ${labelTipoComprobante(c.tipo_comprobante)} ${c.numero_comprobante}? Aplica cuenta, stock y costo según la regla del proveedor.`)) return;
    const r = await fetch(`/api/admin/comprobantes/${c.id_comprobante}/aprobar`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ aprobar: true }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setMsg(j.error ?? "No se pudo aprobar"); return; }
    setMsg(`✓ Aprobado. ${((j.pasos ?? []) as { detalle: string }[]).map((p) => p.detalle).join(" · ")}`);
    cargar();
  }

  const totalFiltrado = useMemo(() => compsVisibles.reduce((s, c) => s + Number(c.total_comprobante), 0), [compsVisibles]);
  // Filtro: todo el catálogo + cualquier valor que ya esté cargado (incluye históricos fuera de catálogo)
  const tiposEnLista = useMemo(() => [...new Set([...TIPOS_COMPROBANTE, ...comps.map((c) => c.tipo_comprobante)])].sort(), [comps]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold">Comprobantes</h1>
        <button className={BTN + " bg-accent text-accent-fg border-transparent"} onClick={() => setNuevo(true)}>Cargar comprobante</button>
      </div>
      {msg && <p className={`text-sm ${msg.startsWith("✓") ? "text-neutral-600" : "text-muted"}`}>{msg}</p>}

      {nuevo && (
        <NuevoComprobante onCerrar={() => setNuevo(false)} onListo={() => { cargar(); setMsg("✓ Comprobante cargado."); }} />
      )}

      {/* ── Grilla de comprobantes ── */}
      <div className="space-y-2">
        <div className="flex flex-wrap gap-2">
          <select className={BTN} value={filtTipo} onChange={(e) => setFiltTipo(e.target.value)}>
            <option value="">Todos los comprobantes</option>
            {tiposEnLista.map((t) => (
              <option key={t} value={t}>
                {labelTipoComprobante(t)}{(TIPOS_COMPROBANTE as readonly string[]).includes(t) ? "" : ` (valor no estándar: ${t})`}
              </option>
            ))}
          </select>
          <select className={BTN} value={filtProv} onChange={(e) => setFiltProv(e.target.value)}>
            <option value="">Todos los proveedores</option>
            {provs.map((p) => <option key={p.id_proveedor} value={p.id_proveedor}>{p.razon_social}</option>)}
          </select>
          {(filtProv || filtTipo) && (
            <button className={BTN} onClick={() => { setFiltProv(""); setFiltTipo(""); }}>Limpiar</button>
          )}
          <span className="ml-auto self-center text-sm text-muted">{compsVisibles.length} / {comps.length} · <span className="font-semibold">{money(totalFiltrado)}</span></span>
        </div>

        <div className="overflow-x-auto rounded-lg border border-line bg-panel">
          <table className="w-full text-sm">
            <thead className="text-left text-muted">
              <tr>
                <th className="p-2">Fecha</th>
                <th className="p-2">Proveedor</th>
                <th className="p-2">Tipo</th>
                <th className="p-2">Número</th>
                <th className="p-2">Estado</th>
                <th className="p-2">Stock</th>
                <th className="p-2">Cuenta</th>
                <th className="p-2 text-right">Importe</th>
                <th className="p-2"></th>
              </tr>
            </thead>
            <tbody>
              {compsVisibles.map((c) => {
                const sentidoStock = sentidoAccion(c.accion_stock);
                const sentidoCta = sentidoAccion(c.accion_cta_cte);
                const aprobado = c.estado === "APROBADO";
                return (
                  <tr key={c.id_comprobante} className="border-t border-line hover:bg-hover">
                    <td className="p-2 whitespace-nowrap">{new Date(c.fecha_comprobante + "T12:00").toLocaleDateString("es-AR")}</td>
                    <td className="p-2">{c.proveedores?.razon_social ?? "—"}</td>
                    <td className="p-2">{labelTipoComprobante(c.tipo_comprobante)}</td>
                    <td className="p-2">{c.numero_comprobante}</td>
                    <td className="p-2">
                      <span className="inline-flex items-center gap-2">
                        {aprobado ? "Aprobado" : c.estado === "REVISAR" ? "REVISAR" : "Pendiente"}
                        {c.estado !== "APROBADO" && c.estado !== "ANULADO" && <button className={BTN + " text-xs"} onClick={() => aprobarComp(c)}>Aprobar</button>}
                      </span>
                    </td>
                    <td className="p-2" title="Lo fija la regla del proveedor para este tipo">{sentidoStock ?? "Sin acción"}</td>
                    <td className="p-2" title="Lo fija la regla del proveedor para este tipo">{sentidoCta ?? "Sin acción"}</td>
                    <td className="p-2 text-right whitespace-nowrap">{money(Number(c.total_comprobante))}</td>
                    <td className="p-2">
                      <span className="inline-flex items-start gap-1">
                        <button className={BTN + " text-xs"} onClick={() => setEditandoComp(c.id_comprobante)}>Editar</button>
                        <BorrarComprobante id={c.id_comprobante} onListo={cargar} />
                      </span>
                    </td>
                  </tr>
                );
              })}
              {!compsVisibles.length && (
                <tr><td className="p-3 text-muted" colSpan={9}>{comps.length ? "Sin resultados." : "Todavía no hay comprobantes."}</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal editar comprobante existente */}
      {editandoComp != null && (
        <EditarComprobante
          idComprobante={editandoComp}
          onCerrar={() => setEditandoComp(null)}
          onListo={() => { setEditandoComp(null); cargar(); }}
        />
      )}
    </div>
  );
}
