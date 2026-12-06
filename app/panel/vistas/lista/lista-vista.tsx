"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { supabaseBrowser } from "@/lib/supabase/client";
import { traerTodo } from "@/lib/supabase/todo";
import { CATALOGOS } from "@/lib/vistas-columnas";
import { useColumnas } from "@/lib/use-columnas";
import CeldaEdit, { type TipoCelda } from "@/components/panel/CeldaEdit";
import { calcular, IVA_DEFAULT, ivaDeProducto } from "@/lib/calculos-costos";

type Fila = Record<string, unknown>;
const n = (v: unknown) => Number(v ?? 0);
const money = (v: number) => v.toLocaleString("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 2 });
const f = (v: unknown) => v ? new Date(String(v + "T12:00")).toLocaleDateString("es-AR") : "—";
const fh = (v: unknown) => v ? new Date(String(v)).toLocaleString("es-AR") : "—";

export default function ListaVista({ rol }: { rol: string }) {
  const { columnas, cargando: cargandoCols } = useColumnas("lista");
  const cols = columnas.filter((c) => c.visibilidad !== "privada" || rol === "administrador");
  const defs = useMemo(() => new Map(CATALOGOS.lista.map((d) => [d.key, d])), []);
  const [filas, setFilas] = useState<Fila[]>([]);
  const [cargando, setCargando] = useState(true);
  const [q, setQ] = useState("");
  const [proveedor, setProveedor] = useState("");
  const [marcados, setMarcados] = useState<Set<number>>(new Set());
  const [msg, setMsg] = useState("");
  const [rev, setRev] = useState(0); // al guardar una celda se vuelve a leer todo

  useEffect(() => {
    let vivo = true;
    const sb = supabaseBrowser();
    (async () => {
      const [h, pr, pre, prov, al] = await Promise.all([
        traerTodo<Fila>((a, b) => sb.from("historial_costos_producto").select("*").eq("tipo_fuente", "lista").order("fecha_documento", { ascending: false }).order("id_historial", { ascending: false }).range(a, b)),
        traerTodo<Fila>((a, b) => sb.from("productos").select("id_producto,nombre,codigo_ean,descuento_pct,tiene_iva,iva_pct,costo_base,percepcion_pct,retencion_pct,es_insumo").range(a, b)),
        traerTodo<Fila>((a, b) => sb.from("precios").select("id_producto,costo_unitario").range(a, b)),
        traerTodo<Fila>((a, b) => sb.from("proveedores").select("id_proveedor,razon_social").range(a, b)),
        traerTodo<Fila>((a, b) => sb.from("alias_producto_proveedor").select("id_producto,id_proveedor").range(a, b)),
      ]);
      if (!vivo) return;
      // Proveedor actual del producto: el de su primer alias (misma definición que la vista Producto).
      const provActual = new Map<number, number>();
      for (const a of (al.data ?? [])) if (a.id_producto && a.id_proveedor && !provActual.has(n(a.id_producto))) provActual.set(n(a.id_producto), n(a.id_proveedor));
      const prod = new Map((pr.data ?? []).map((p) => [n(p.id_producto), p]));
      const prec = new Map((pre.data ?? []).map((p) => [n(p.id_producto), n(p.costo_unitario)]));
      const provN = new Map((prov.data ?? []).map((p) => [n(p.id_proveedor), String(p.razon_social)]));
      const vistos = new Set<number>();
      const lista = (h.data ?? []).filter((x) => {
        const id = n(x.id_producto);
        if (!id || vistos.has(id)) return false;
        vistos.add(id); return true;
      }).map((x) => {
        const idp = n(x.id_producto);
        const p = prod.get(idp) ?? {};
        const actual = prec.get(idp) ?? 0;
        const precio = n(x.precio_unitario);
        const dto = n(p.descuento_pct);
        const ivaP = ivaDeProducto(p);
        const calcLista = calcular({ X: precio, descPct: n(x.descuento_pct), ivaPct: ivaP, piibbPct: n(p.percepcion_pct), pivaPct: n(p.retencion_pct) });
        // X (costo base) es neto: se compara neto contra neto. precios.costo_unitario ya trae IVA y percepciones.
        const Xactual = n(p.costo_base ?? actual);
        const calcActual = calcular({ X: Xactual, descPct: dto, ivaPct: ivaP, piibbPct: n(p.percepcion_pct), pivaPct: n(p.retencion_pct) });
        const dif = Math.round((precio - Xactual) * 100) / 100;
        const comp = !p.nombre ? "—" : Math.abs(dif) < 0.005 ? "IGUAL" : dif > 0 ? "MAYOR" : "MENOR";
        const fd = String(x.fecha_documento ?? "");
        const m = fd.match(/^(\d{4})-(\d{2})-(\d{2})/);
        return {
          ...x,
          _producto: p.nombre ?? `Producto ${idp}`,
          _unit_costo: precio,
          _descuento: n(x.descuento_pct),
          _iva: ivaP,
          _piibb: n(p.percepcion_pct),
          _piva: n(p.retencion_pct),
          _unit_total: calcLista.total,
          _imp_desc: calcLista.impDesc,
          _imp_iva: calcLista.impIva,
          _imp_piibb: calcLista.impIIBB,
          _imp_piva: calcLista.impPiva,
          _proveedor: provN.get(n(x.id_proveedor)) ?? "—",
          _proveedor_act: provN.get(provActual.get(idp) ?? 0) ?? "—",
          _numero: m ? `${m[3]}${m[2]}${m[1]}` : "—",
          _id_lista: x.numero_documento,
          _lista: x.fecha_documento,
          _fecha: x.fecha_registro,
          _fecha_u: x.fecha_registro,
          _ean: p.codigo_ean,
          _unit_costo_act: Xactual, // base limpia X, comparable con UnitCosto (no el Total con IVA)
          _descuento_act: dto,
          _iva_act: ivaP,
          _piibb_act: n(p.percepcion_pct),
          _piva_act: n(p.retencion_pct),
          _unit_total_act: calcActual.total,
          _insumo: !!p.es_insumo,
          _comp: comp,
          _estado: !p.nombre ? "SIN PRODUCTO" : comp === "IGUAL" ? "ACTUALIZADO" : "ACTUALIZACION PENDIENTE",
        };
      });
      setFilas(lista);
      setCargando(false);
    })();
    return () => { vivo = false; };
  }, [rev]);

  // Columnas editables. El Nro y el IdLista son automáticos y solo identifican: no se editan. Lo calculado tampoco.
  const EDIT: Record<string, { tipo: TipoCelda; valor: string }> = {
    unit_costo: { tipo: "numero", valor: "_unit_costo" },
    descuento: { tipo: "numero", valor: "_descuento" },
    lista: { tipo: "fecha", valor: "_lista" },
    usuario: { tipo: "texto", valor: "usuario_responsable" },
    ean: { tipo: "texto", valor: "_ean" },
    insumo: { tipo: "bool", valor: "_insumo" },
  };

  // Confirma la lista: aplica el costo de la lista a los productos marcados que difieren (con las reglas de precios).
  const [actualizando, setActualizando] = useState(false);
  async function actualizarMarcados() {
    const filasMarcadas = filas.filter((x) => marcados.has(n(x.id_producto)) && x._comp !== "IGUAL" && x._comp !== "—");
    if (!filasMarcadas.length) { setMsg("Marcá al menos un producto que difiera (MAYOR o MENOR)."); return; }
    setActualizando(true); setMsg("Actualizando…");
    try {
      const r = await fetch("/api/admin/listas/actualizar", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: filasMarcadas.map((x) => n(x.id_historial)) }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setMsg(j.error ?? "No se pudo actualizar"); return; }
      const res = (j.resultados ?? []) as { estado: string; detalle: string }[];
      const pendientes = res.filter((x) => x.estado !== "aplicado");
      setMsg(`${j.aplicados} producto(s) actualizados.` + (pendientes.length ? ` ${pendientes.length} no se aplicaron: ${[...new Set(pendientes.map((p) => p.estado))].join(", ")} (los costos que bajan se confirman en Productos → Costo bajó).` : ""));
      setMarcados(new Set());
      setRev((v) => v + 1);
    } finally { setActualizando(false); }
  }

  async function editar(x: Fila, key: string, valor: string | boolean): Promise<string | null> {
    const sb = supabaseBrowser();
    const num = Number(String(valor).replace(",", "."));
    const esNum = Number.isFinite(num) && String(valor).trim() !== "";
    let error: { message: string } | null = null;
    switch (key) {
      case "unit_costo": if (!esNum || num <= 0) return "Costo inválido"; ({ error } = await sb.from("historial_costos_producto").update({ precio_unitario: num }).eq("id_historial", n(x.id_historial))); break;
      case "descuento": if (!esNum || num < 0 || num >= 100) return "Descuento entre 0 y 99,99"; ({ error } = await sb.from("historial_costos_producto").update({ descuento_pct: num }).eq("id_historial", n(x.id_historial))); break;
      case "lista": if (!/^\d{4}-\d{2}-\d{2}$/.test(String(valor))) return "Fecha inválida"; ({ error } = await sb.from("historial_costos_producto").update({ fecha_documento: String(valor) }).eq("id_historial", n(x.id_historial))); break;
      case "usuario": ({ error } = await sb.from("historial_costos_producto").update({ usuario_responsable: String(valor).trim() || null }).eq("id_historial", n(x.id_historial))); break;
      case "ean": ({ error } = await sb.from("productos").update({ codigo_ean: String(valor).trim() || null }).eq("id_producto", n(x.id_producto))); break;
      case "insumo": ({ error } = await sb.from("productos").update({ es_insumo: valor === true }).eq("id_producto", n(x.id_producto))); break;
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
      case "check": return <input type="checkbox" checked={marcados.has(n(v("id_producto")))}
        onChange={(e) => setMarcados((s) => { const q2 = new Set(s); if (e.target.checked) q2.add(n(v("id_producto"))); else q2.delete(n(v("id_producto"))); return q2; })} aria-label={`Marcar ${String(v("_producto"))}`} />;
      case "tipo": return "LISTA";
      case "numero": return String(v("_numero") ?? "—");
      case "id_lista": return String(v("_id_lista") ?? "—");
      case "id_producto": return n(v("id_producto"));
      case "producto": return <span className="font-medium">{String(v("_producto") ?? "")}</span>;
      case "unit_costo": return money(n(v("_unit_costo")));
      case "descuento": return `${n(v("_descuento"))}%`;
      case "imp_desc": return money(n(v("_imp_desc")));
      case "iva": return `${n(v("_iva"))}%`;
      case "imp_iva": return money(n(v("_imp_iva")));
      case "piibb": return `${n(v("_piibb"))}%`;
      case "imp_piibb": return money(n(v("_imp_piibb")));
      case "piva": return `${n(v("_piva"))}%`;
      case "imp_piva": return money(n(v("_imp_piva")));
      case "unit_total": return money(n(v("_unit_total")));
      case "proveedor": return String(v("_proveedor") ?? "—");
      case "proveedor_act": return String(v("_proveedor_act") ?? "—");
      case "lista": return f(String(v("_lista") ?? "").slice(0, 10));
      case "fecha": return v("_fecha") ? new Date(String(v("_fecha"))).toLocaleDateString("es-AR") : "—";
      case "usuario": return String(v("usuario_responsable") ?? "") || "—";
      case "fecha_u": return fh(v("_fecha_u"));
      case "ean": return String(v("_ean") ?? "") || "—";
      case "unit_costo_act": return money(n(v("_unit_costo_act")));
      case "descuento_act": return `${n(v("_descuento_act"))}%`;
      case "iva_act": return `${n(v("_iva_act"))}%`;
      case "piibb_act": return `${n(v("_piibb_act"))}%`;
      case "piva_act": return `${n(v("_piva_act"))}%`;
      case "unit_total_act": return money(n(v("_unit_total_act")));
      case "id_proveedor": return n(v("id_proveedor")) || "—";
      case "insumo": return v("_insumo") ? "Sí" : "No";
      case "comparaciones": return <span className={v("_comp") === "MAYOR" ? "font-semibold text-accent" : v("_comp") === "MENOR" ? "font-semibold text-neutral-600" : "text-muted"}>{String(v("_comp"))}</span>;
      case "costo": return v("_estado") === "SIN PRODUCTO" ? "—" : money(n(v("_unit_costo")));
      case "total": return v("_estado") === "SIN PRODUCTO" ? "—" : money(n(v("_unit_total")));
      case "estado": return <span className={v("_estado") === "ACTUALIZACION PENDIENTE" ? "font-semibold text-accent" : v("_estado") === "ACTUALIZADO" ? "text-neutral-600" : "text-muted"}>{String(v("_estado"))}</span>;
      default: return "—";
    }
  }

  const proveedores = [...new Set(filas.map((x) => String(x._proveedor)))].sort();
  const visibles = filas.filter((x) => {
    if (proveedor && x._proveedor !== proveedor) return false;
    if (!q) return true;
    const t = q.toLowerCase();
    return String(x._producto ?? "").toLowerCase().includes(t) || String(x._id_lista ?? "").toLowerCase().includes(t);
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold">Lista · vista nueva</h1>
          <p className="text-sm text-muted">Comparación de la lista con los valores actuales. Marcá los productos a actualizar.</p>
        </div>
        <Link href="/panel/laboratorio/vistas" className="text-sm underline">Armar columnas →</Link>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar producto o lista…"
          className="w-full max-w-sm rounded-md border border-line bg-panel px-3 py-2 text-sm" />
        <select value={proveedor} onChange={(e) => setProveedor(e.target.value)} className="rounded-md border border-line bg-panel px-2 py-2 text-sm">
          <option value="">Todos los proveedores</option>
          {proveedores.map((p) => <option key={p} value={p}>{p}</option>)}
        </select>
        <button onClick={() => setMarcados(new Set(visibles.map((x) => n(x.id_producto))))} className="rounded-md border border-line px-3 py-2 text-sm hover:bg-hover">Marcar todos</button>
        <button onClick={() => setMarcados(new Set())} className="rounded-md border border-line px-3 py-2 text-sm hover:bg-hover">Desmarcar todos</button>
        <span className="text-sm text-muted">{marcados.size} marcados</span>
        <button onClick={actualizarMarcados} disabled={!marcados.size || actualizando}
          title="Aplica el costo de la lista a los productos marcados que difieren: actualiza el costo base, el costo con IVA y los precios."
          className="rounded-md bg-accent px-4 py-2 text-sm font-semibold text-accent-fg disabled:opacity-40">
          {actualizando ? "Actualizando…" : `Actualizar marcados (${marcados.size})`}
        </button>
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
              {visibles.slice(0, 500).map((x, i) => (
                <tr key={i} className="border-t border-line hover:bg-hover/30">
                  {cols.map((c) => <td key={c.key} className="whitespace-nowrap p-2 font-mono">
                    {c.editable && EDIT[c.key]
                      ? <CeldaEdit key={`${n(x.id_historial)}-${c.key}-${String(x[EDIT[c.key].valor] ?? "")}`} valor={x[EDIT[c.key].valor] as string | number | boolean | null} tipo={EDIT[c.key].tipo}
                          onGuardar={(v) => editar(x, c.key, v)} />
                      : celda(c.key, x)}
                  </td>)}
                </tr>
              ))}
            </tbody>
          </table>
          {visibles.length > 500 && <p className="p-2 text-xs text-muted">Mostrando 500 de {visibles.length} filas.</p>}
        </div>
      )}
    </div>
  );
}
