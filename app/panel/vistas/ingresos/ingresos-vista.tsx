"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import FechaCompacta from "@/components/panel/FechaCompacta";
import { calcular, IVA_DEFAULT } from "@/lib/calculos-costos";
import { supabaseBrowser } from "@/lib/supabase/client";
import { traerTodo } from "@/lib/supabase/todo";
import { CATALOGOS } from "@/lib/vistas-columnas";
import { useColumnas } from "@/lib/use-columnas";

type Fila = Record<string, unknown>;
const n = (v: unknown) => Number(v ?? 0);
const money = (v: number) => v.toLocaleString("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 2 });
const fh = (v: unknown) => v ? new Date(String(v)).toLocaleString("es-AR") : "—";
const f = (v: unknown) => v ? new Date(String(v + "T12:00")).toLocaleDateString("es-AR") : "—";

export default function IngresosVista({ rol }: { rol: string }) {
  const { columnas, cargando: cargandoCols } = useColumnas("ingresos");
  const cols = columnas.filter((c) => c.visibilidad !== "privada" || rol === "administrador");
  const defs = useMemo(() => new Map(CATALOGOS.ingresos.map((d) => [d.key, d])), []);
  const [filas, setFilas] = useState<Fila[]>([]);
  const [cargando, setCargando] = useState(true);
  const [q, setQ] = useState("");
  const [filtroEstado, setFiltroEstado] = useState("");
  const [filtroTipo, setFiltroTipo] = useState("");
  const [msg, setMsg] = useState("");

  useEffect(() => {
    let vivo = true;
    const sb = supabaseBrowser();
    (async () => {
      const [it, co, pr, pre, prov] = await Promise.all([
        traerTodo<Fila>((a, b) => sb.from("items_compra").select("*").order("id_item").range(a, b)),
        traerTodo<Fila>((a, b) => sb.from("comprobantes_compra").select("*").range(a, b)),
        traerTodo<Fila>((a, b) => sb.from("productos").select("id_producto,nombre,codigo_ean,vencimiento,descuento_pct,tiene_iva,iva_pct,costo_base,percepcion_pct,retencion_pct,es_insumo").range(a, b)),
        traerTodo<Fila>((a, b) => sb.from("precios").select("id_producto,costo_unitario").range(a, b)),
        traerTodo<Fila>((a, b) => sb.from("proveedores").select("id_proveedor,razon_social").range(a, b)),
      ]);
      if (!vivo) return;
      const comp = new Map((co.data ?? []).map((c) => [n(c.id_comprobante), c]));
      const prod = new Map((pr.data ?? []).map((p) => [n(p.id_producto), p]));
      const prec = new Map((pre.data ?? []).map((p) => [n(p.id_producto), n(p.costo_unitario)]));
      const provN = new Map((prov.data ?? []).map((p) => [n(p.id_proveedor), String(p.razon_social)]));
      const al = await traerTodo<Fila>((a, b) => sb.from("alias_producto_proveedor").select("id_producto,id_proveedor").range(a, b));
      const provAlias = new Map<number, number>();
      for (const x of (al.data ?? [])) if (x.id_producto && x.id_proveedor && !provAlias.has(n(x.id_producto))) provAlias.set(n(x.id_producto), n(x.id_proveedor));
      setFilas((it.data ?? []).map((i) => {
        const c = comp.get(n(i.id_comprobante)) ?? {};
        const idp = n(i.id_producto);
        const p = prod.get(idp) ?? {};
        const unit = n(i.importe_total) / (n(i.cantidad) || 1);
        // IVA del producto vigente (columna "actual"). El renglón se toma tal cual viene cargado, sin despejes automáticos.
        const ivaProd = p.iva_pct == null || p.iva_pct === "" ? (p.tiene_iva ? IVA_DEFAULT : 0) : n(p.iva_pct);
        const ivaUsado = n(i.iva_pct ?? IVA_DEFAULT);
        const xLimpio = n(i.precio_unitario);
        // perc_iibb / perc_iva del renglón son IMPORTES en pesos: se pasan a % de la base para no mezclar unidades.
        const baseRenglon = xLimpio * (n(i.cantidad) || 0);
        const pctDe = (importe: number) => (baseRenglon > 0 ? Math.round((importe / baseRenglon) * 10000) / 100 : 0);
        const piibbPct = pctDe(n(i.perc_iibb));
        const pivaPct = pctDe(n(i.perc_iva));
        return {
          ...i,
          _id_ingreso: n(i.id_item),
          _producto: p.nombre ?? i.descripcion_original,
          _icantidad: n(i.cantidad),
          _unit_costo: xLimpio,
          _descuento: n(i.descuento_pct),
          _iva: ivaUsado,
          _piibb: piibbPct,
          _piva: pivaPct,
          _unit_total: calcular({ X: xLimpio, descPct: n(i.descuento_pct), ivaPct: ivaUsado, piibbPct, pivaPct }).total,
          _vencimiento: p.vencimiento,
          _proveedor: provN.get(n(c.id_proveedor)) ?? "—",
          _comprobante: c.numero_comprobante,
          _fecha: c.fecha_comprobante,
          _usuario: c.usuario_responsable ?? c.aprobado_por,
          _fecha_u: c.fecha_aprobacion ?? c.fecha_registro,
          _ean: p.codigo_ean,
          _act_unit_costo: n(p.costo_base ?? prec.get(idp)), // base limpia X, no el Total con IVA
          _act_descuento: n(p.descuento_pct),
          _act_iva: ivaProd,
          _act_piibb: n(p.percepcion_pct),
          _act_piva: n(p.retencion_pct),
          _act_unit_total: calcular({
            X: n(p.costo_base ?? prec.get(idp)), descPct: n(p.descuento_pct),
            ivaPct: p.iva_pct == null || p.iva_pct === "" ? (p.tiene_iva ? IVA_DEFAULT : 0) : n(p.iva_pct),
            piibbPct: n(p.percepcion_pct), pivaPct: n(p.retencion_pct),
          }).total,
          _act_id_proveedor: provAlias.get(idp) ?? n(c.id_proveedor),
          _act_insumo: !!p.es_insumo,
          _estado: i.estado_coincidencia,
          _tipo_comp: c.tipo_comprobante,
          _total: n(i.importe_total),
          _efecto: [c.imputa_cta_cte ? "Cta" : null, c.imputa_stock ? "Stock" : null, c.imputa_costo ? "Costo" : null].filter(Boolean).join(" · ") || "—",
          _nota: c.nota_revision,
        };
      }));
      setCargando(false);
    })();
    return () => { vivo = false; };
  }, []);

  async function guardarVencimiento(x: Fila, iso: string) {
    const { error } = await supabaseBrowser().from("productos").update({ vencimiento: iso }).eq("id_producto", n(x.id_producto));
    setMsg(error ? error.message : "Vencimiento guardado");
  }

  function celda(key: string, x: Fila): React.ReactNode {
    const v = (k: string) => x[k];
    switch (key) {
      case "id_ingreso": return <Link className="underline" href={`/panel/ingreso/revision/${n(v("id_comprobante"))}`}>{n(v("_id_ingreso"))}</Link>;
      case "id_producto": return n(v("id_producto")) || "—";
      case "producto": return <span className="font-medium">{String(v("_producto") ?? "")}</span>;
      case "icantidad": return n(v("_icantidad"));
      case "unit_costo": return money(n(v("_unit_costo")));
      case "descuento": return `${n(v("_descuento"))}%`;
      case "iva": return `${n(v("_iva"))}%`;
      case "piibb": return money(n(v("_piibb")));
      case "piva": return money(n(v("_piva")));
      case "unit_total": return money(n(v("_unit_total")));
      case "vencimiento": return <FechaCompacta valor={v("_vencimiento") ? String(v("_vencimiento")).slice(0, 10) : null} />;
      case "proveedor": return String(v("_proveedor") ?? "—");
      case "comprobante": return String(v("_comprobante") ?? "—");
      case "fecha": return f(v("_fecha"));
      case "usuario": return String(v("_usuario") ?? "—");
      case "fecha_u": return fh(v("_fecha_u"));
      case "ean": return String(v("_ean") ?? "—");
      case "act_unit_costo": return money(n(v("_act_unit_costo")));
      case "act_descuento": return `${n(v("_act_descuento"))}%`;
      case "act_iva": return `${n(v("_act_iva"))}%`;
      case "act_piibb": return money(n(v("_act_piibb")));
      case "act_piva": return money(n(v("_act_piva")));
      case "act_unit_total": return money(n(v("_act_unit_total")));
      case "act_id_proveedor": return n(v("_act_id_proveedor")) || "—";
      case "insumo": return v("_act_insumo") ? "sí" : "no";
      case "estado": return String(v("_estado") ?? "—");
      case "tipo_comp": return String(v("_tipo_comp") ?? "—");
      case "total": return money(n(v("_total")));
      case "efecto": return String(v("_efecto") ?? "—");
      case "nota": return <span className="block max-w-40 truncate" title={String(v("_nota") ?? "")}>{String(v("_nota") ?? "") || "—"}</span>;
      default: return "—";
    }
  }

  const visibles = filas.filter((x) => {
    if (filtroEstado && x._estado !== filtroEstado) return false;
    if (filtroTipo && x._tipo_comp !== filtroTipo) return false;
    if (!q) return true;
    const t = q.toLowerCase();
    return String(x._producto ?? "").toLowerCase().includes(t) || String(x._proveedor ?? "").toLowerCase().includes(t) || String(x._comprobante ?? "").includes(q);
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold">Ingresos · vista nueva</h1>
          <p className="text-sm text-muted">Columnas y comparaciones según el armador del Laboratorio.</p>
        </div>
        <Link href="/panel/laboratorio/vistas" className="text-sm underline">Armar columnas →</Link>
      </div>
      <div className="flex flex-wrap gap-2">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar producto, proveedor o comprobante…"
          className="w-full max-w-sm rounded-md border border-line bg-panel px-3 py-2 text-sm" />
        <select value={filtroEstado} onChange={(e) => setFiltroEstado(e.target.value)} className="rounded-md border border-line bg-panel px-2 py-2 text-sm">
          <option value="">Todos los estados</option>
          {["COINCIDE", "MANUAL", "SIN_COINCIDENCIA", "IGNORAR", "DESCARTADO"].map((e) => <option key={e} value={e}>{e}</option>)}
        </select>
        <select value={filtroTipo} onChange={(e) => setFiltroTipo(e.target.value)} className="rounded-md border border-line bg-panel px-2 py-2 text-sm">
          <option value="">Todos los tipos</option>
          {["FACTURA_A", "FACTURA_B", "FACTURA_C", "NOTA_CREDITO_A", "NOTA_CREDITO_B", "TRANSFERENCIAS", "REMITO"].map((e) => <option key={e} value={e}>{e}</option>)}
        </select>
      </div>
      {msg && <p className="rounded border border-line bg-panel p-2 text-sm">{msg}</p>}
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
            </tr></thead>
            <tbody>
              {visibles.slice(0, 400).map((x, i) => (
                <tr key={i} className="border-t border-line hover:bg-hover/30">
                  {cols.map((c) => <td key={c.key} className="whitespace-nowrap p-2 font-mono">
                    {c.key === "vencimiento"
                      ? <FechaCompacta valor={x._vencimiento ? String(x._vencimiento).slice(0, 10) : null}
                          onGuardar={c.editable ? (iso) => guardarVencimiento(x, iso) : undefined} />
                      : celda(c.key, x)}
                  </td>)}
                </tr>
              ))}
            </tbody>
          </table>
          {visibles.length > 400 && <p className="p-2 text-xs text-muted">Mostrando 400 de {visibles.length} renglones.</p>}
        </div>
      )}
    </div>
  );
}
