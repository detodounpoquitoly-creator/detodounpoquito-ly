"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import FechaCompacta from "@/components/panel/FechaCompacta";
import CeldaEdit, { type TipoCelda } from "@/components/panel/CeldaEdit";
import { calcular, IVA_DEFAULT, ivaDeProducto } from "@/lib/calculos-costos";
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
  const [rev, setRev] = useState(0); // al guardar una celda se vuelve a leer todo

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
        const ivaProd = ivaDeProducto(p);
        const ivaUsado = n(i.iva_pct ?? IVA_DEFAULT);
        const xLimpio = n(i.precio_unitario);
        // perc_iibb / perc_iva del renglón son IMPORTES en pesos: se pasan a % de la base para no mezclar unidades.
        const baseRenglon = xLimpio * (n(i.cantidad) || 0);
        const pctDe = (importe: number) => (baseRenglon > 0 ? Math.round((importe / baseRenglon) * 10000) / 100 : 0);
        const piibbPct = pctDe(n(i.perc_iibb));
        const pivaPct = pctDe(n(i.perc_iva));
        const cI = calcular({ X: xLimpio, descPct: n(i.descuento_pct), ivaPct: ivaUsado, piibbPct, pivaPct });
        return {
          ...i,
          _id_ingreso: n(i.id_item),
          _producto: p.nombre ?? i.descripcion_original,
          _icantidad: n(i.cantidad),
          _unit_costo: xLimpio,
          _descuento: n(i.descuento_pct),
          _iva: ivaUsado,
          _piibb: n(i.perc_iibb), // pesos (mismo valor que se edita)
          _piva: n(i.perc_iva),
          _unit_total: cI.total,
          _imp_desc: cI.impDesc,
          _imp_iva: cI.impIva,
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
            ivaPct: ivaDeProducto(p),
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
      }).sort((a, b) => { // más reciente primero por fecha del comprobante; sin fecha al final
        const fa = String(a._fecha ?? ""), fb = String(b._fecha ?? "");
        return fa === fb ? n(b._id_ingreso) - n(a._id_ingreso) : !fa ? 1 : !fb ? -1 : fb.localeCompare(fa);
      }));
      setCargando(false);
    })();
    return () => { vivo = false; };
  }, [rev]);

  async function guardarVencimiento(x: Fila, iso: string) {
    const { error } = await supabaseBrowser().from("productos").update({ vencimiento: iso }).eq("id_producto", n(x.id_producto));
    setMsg(error ? error.message : "Vencimiento guardado");
  }

  // Columnas editables: cómo se edita cada una. Lo calculado (totales, "Act", efectos) nunca se edita.
  const EDIT: Record<string, { tipo: TipoCelda; valor: string; opciones?: { v: string; l: string }[] }> = {
    id_producto: { tipo: "numero", valor: "id_producto" },
    icantidad: { tipo: "numero", valor: "_icantidad" },
    unit_costo: { tipo: "numero", valor: "_unit_costo" },
    descuento: { tipo: "numero", valor: "_descuento" },
    iva: { tipo: "numero", valor: "_iva" },
    piibb: { tipo: "numero", valor: "_piibb" },
    piva: { tipo: "numero", valor: "_piva" },
    estado: { tipo: "select", valor: "_estado", opciones: ["COINCIDE", "MANUAL", "SIN_COINCIDENCIA", "IGNORAR", "DESCARTADO"].map((v) => ({ v, l: v })) },
    comprobante: { tipo: "texto", valor: "_comprobante" },
    fecha: { tipo: "fecha", valor: "_fecha" },
    tipo_comp: { tipo: "texto", valor: "_tipo_comp" },
    nota: { tipo: "texto", valor: "_nota" },
    ean: { tipo: "texto", valor: "_ean" },
    insumo: { tipo: "bool", valor: "_act_insumo" },
  };

  async function editar(x: Fila, key: string, valor: string | boolean): Promise<string | null> {
    const sb = supabaseBrowser();
    const idItem = n(x.id_item), idComp = n(x.id_comprobante), idProd = n(x.id_producto);
    const num = Number(String(valor).replace(",", "."));
    const esNum = Number.isFinite(num) && String(valor).trim() !== "";
    const importe = (cant: number, precio: number, dto: number) => Math.round(cant * precio * (1 - dto / 100) * 100) / 100;
    let error: { message: string } | null = null;
    const item = async (campos: Record<string, unknown>) => {
      const cant = (campos.cantidad as number | undefined) ?? n(x.cantidad);
      const precio = (campos.precio_unitario as number | undefined) ?? n(x.precio_unitario);
      const dto = (campos.descuento_pct as number | undefined) ?? n(x.descuento_pct);
      ({ error } = await sb.from("items_compra").update({ ...campos, importe_total: importe(cant, precio, dto) }).eq("id_item", idItem));
    };
    switch (key) {
      case "icantidad": if (!esNum || num <= 0) return "Cantidad inválida"; await item({ cantidad: num }); break;
      case "unit_costo": if (!esNum || num < 0) return "Costo inválido"; await item({ precio_unitario: num }); break;
      case "descuento": if (!esNum || num < 0 || num >= 100) return "Descuento entre 0 y 99,99"; await item({ descuento_pct: num }); break;
      case "iva": if (!esNum || num < 0 || num > 100) return "IVA entre 0 y 100"; ({ error } = await sb.from("items_compra").update({ iva_pct: num }).eq("id_item", idItem)); break;
      case "piibb": if (!esNum || num < 0) return "Valor inválido"; ({ error } = await sb.from("items_compra").update({ perc_iibb: num }).eq("id_item", idItem)); break;
      case "piva": if (!esNum || num < 0) return "Valor inválido"; ({ error } = await sb.from("items_compra").update({ perc_iva: num }).eq("id_item", idItem)); break;
      case "id_producto": {
        if (!esNum || !Number.isInteger(num) || num <= 0) return "IdProducto inválido";
        const { data: p } = await sb.from("productos").select("id_producto").eq("id_producto", num).maybeSingle();
        if (!p) return "No existe ese producto";
        ({ error } = await sb.from("items_compra").update({ id_producto: num, estado_coincidencia: "MANUAL" }).eq("id_item", idItem));
        break;
      }
      case "estado": ({ error } = await sb.from("items_compra").update({ estado_coincidencia: String(valor) }).eq("id_item", idItem)); break;
      case "comprobante": {
        const v = String(valor).trim();
        if (!v || /^(BORRADOR|TRANSF)-/.test(v)) return "Es el número que trae el comprobante (no un ID del sistema)";
        ({ error } = await sb.from("comprobantes_compra").update({ numero_comprobante: v }).eq("id_comprobante", idComp));
        break;
      }
      case "fecha": if (!/^\d{4}-\d{2}-\d{2}$/.test(String(valor))) return "Fecha inválida"; ({ error } = await sb.from("comprobantes_compra").update({ fecha_comprobante: String(valor) }).eq("id_comprobante", idComp)); break;
      case "tipo_comp": if (!String(valor).trim()) return "Tipo vacío"; ({ error } = await sb.from("comprobantes_compra").update({ tipo_comprobante: String(valor).trim().toUpperCase() }).eq("id_comprobante", idComp)); break;
      case "nota": ({ error } = await sb.from("comprobantes_compra").update({ nota_revision: String(valor).trim() || null }).eq("id_comprobante", idComp)); break;
      case "ean": ({ error } = await sb.from("productos").update({ codigo_ean: String(valor).trim() || null }).eq("id_producto", idProd)); break;
      case "insumo": ({ error } = await sb.from("productos").update({ es_insumo: valor === true }).eq("id_producto", idProd)); break;
      default: return "Esta columna no se edita";
    }
    if (error) return (error as { message: string }).message;
    setMsg("Guardado");
    setRev((r) => r + 1);
    return null;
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
      case "imp_desc": return money(n(v("_imp_desc")));
      case "iva": return `${n(v("_iva"))}%`;
      case "imp_iva": return money(n(v("_imp_iva")));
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
      case "insumo": return v("_act_insumo") ? "Sí" : "No";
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
                      : c.editable && EDIT[c.key]
                        ? <CeldaEdit key={`${n(x.id_item)}-${c.key}-${String(x[EDIT[c.key].valor] ?? "")}`} valor={x[EDIT[c.key].valor] as string | number | boolean | null} tipo={EDIT[c.key].tipo}
                            opciones={EDIT[c.key].opciones} onGuardar={(v) => editar(x, c.key, v)} />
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
