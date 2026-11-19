"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/client";
import { traerTodo } from "@/lib/supabase/todo";
import { CATALOGOS } from "@/lib/vistas-columnas";
import { useColumnas } from "@/lib/use-columnas";

type Prod = Record<string, unknown>;
const n = (v: unknown) => Number(v ?? 0);
const f = (v: unknown) => new Date(String(v)).toLocaleDateString("es-AR");
const fh = (v: unknown) => v ? new Date(String(v)).toLocaleString("es-AR") : "—";
const money = (v: number) => v.toLocaleString("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 2 });

export default function ProductoVista() {
  const router = useRouter();
  const { columnas, cargando: cargandoCols } = useColumnas("producto");
  const [filas, setFilas] = useState<Prod[]>([]);
  const [cargando, setCargando] = useState(true);
  const [msg, setMsg] = useState("");
  const [q, setQ] = useState("");

  useEffect(() => {
    let vivo = true;
    const sb = supabaseBrowser();
    (async () => {
      const [p, pr, of, sug, al] = await Promise.all([
        traerTodo<Prod>((a, b) => sb.from("productos").select("*").order("nombre").range(a, b)),
        traerTodo<Prod>((a, b) => sb.from("precios").select("*").range(a, b)),
        traerTodo<Prod>((a, b) => sb.from("ofertas").select("id_producto,precio_oferta,activa,desde,hasta").range(a, b)),
        traerTodo<Prod>((a, b) => sb.from("v_compra_sugerida").select("id_producto,sugerido").range(a, b)),
        traerTodo<Prod>((a, b) => sb.from("alias_producto_proveedor").select("id_producto,id_proveedor").range(a, b)),
      ]);
      if (!vivo) return;
      const precios = new Map((pr.data ?? []).map((x) => [n(x.id_producto), x]));
      const ofertas = new Map((of.data ?? []).filter((o) => !!o.activa).map((o) => [n(o.id_producto), n(o.precio_oferta)]));
      const comprar = new Map((sug.data ?? []).map((x) => [n(x.id_producto), n(x.sugerido)]));
      const prov = new Map<number, number>();
      for (const a of (al.data ?? [])) if (a.id_producto && a.id_proveedor && !prov.has(n(a.id_producto))) prov.set(n(a.id_producto), n(a.id_proveedor));
      setFilas((p.data ?? []).map((x) => {
        const id = n(x.id_producto);
        const pre = precios.get(id) ?? {};
        const costo = n(pre.costo_unitario);
        const dto = n(x.descuento_pct);
        return {
          ...x,
          _precio_publico: n(pre.precio_publico),
          _precio_reventa: n(pre.precio_reventa),
          _marg_pub: n(pre.margen_publico),
          _marg_rev: n(pre.margen_reventa),
          _precio_oferta: ofertas.get(id) ?? 0,
          _comprar: comprar.get(id) ?? 0,
          _id_proveedor: prov.get(id) ?? 0,
          _costo: costo,
          _imp_desc: dto > 0 ? costo * dto / 100 : 0,
          _imp_iva: !!x.tiene_iva ? (costo - (dto > 0 ? costo * dto / 100 : 0)) * 0.21 : 0,
          _imp_piibb: n(x.percepcion_pct) > 0 ? costo * n(x.percepcion_pct) / 100 : 0,
          _imp_piva: n(x.retencion_pct) > 0 ? costo * n(x.retencion_pct) / 100 : 0,
        };
      }));
      setCargando(false);
    })();
    return () => { vivo = false; };
  }, []);

  const defs = useMemo(() => new Map(CATALOGOS.producto.map((d) => [d.key, d])), []);
  const visibles = filas.filter((x) => !q || String(x.nombre ?? "").toLowerCase().includes(q.toLowerCase()) || String(x.codigo_interno ?? "").toLowerCase().includes(q.toLowerCase()));

  async function borrar(x: Prod) {
    if (!window.confirm(`¿Borrar ${String(x.nombre)}? Solo se puede si no tiene movimientos.`)) return;
    const r = await fetch("/api/admin/productos/eliminar", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id_producto: n(x.id_producto) }),
    });
    const j = await r.json().catch(() => ({}));
    setMsg(r.ok ? "Producto borrado." : (j.error ?? "No se pudo borrar"));
    if (r.ok) router.refresh();
  }

  // Las celdas son valores o JSX según la columna.
  function celda(key: string, x: Prod): any {
    const v = (k: string) => x[k];
    switch (key) {
      case "sku": return v("codigo_interno");
      case "id_producto": return n(v("id_producto"));
      case "producto": return <span className="font-medium">{String(v("nombre") ?? "")}</span>;
      case "costo": return money(n(v("_costo")));
      case "descuento": return `${n(v("descuento_pct"))}%`;
      case "imp_desc": return money(n(v("_imp_desc")));
      case "iva": return v("tiene_iva") ? "21%" : "—";
      case "imp_iva": return money(n(v("_imp_iva")));
      case "piibb": return `${n(v("percepcion_pct"))}%`;
      case "imp_piibb": return money(n(v("_imp_piibb")));
      case "piva": return `${n(v("retencion_pct"))}%`;
      case "imp_piva": return money(n(v("_imp_piva")));
      case "total": return money(n(v("_costo")) + n(v("_imp_iva")) + n(v("_imp_piibb")) + n(v("_imp_piva")));
      case "stmin": return n(v("stock_minimo"));
      case "ingresos": return money(n(v("ingresos_base")));
      case "stock": return n(v("stock_actual"));
      case "stock_confirmado": return fh(v("stock_confirmado_at"));
      case "vencimiento": return v("vencimiento") ? f(v("vencimiento")) : "—";
      case "compra": return n(v("_comprar")) || "—";
      case "id_proveedor": return n(v("_id_proveedor")) || "—";
      case "id_marca": return v("marca") || "—";
      case "id_categoria": return v("categoria") || "—";
      case "marg_pub": return `${n(v("_marg_pub"))}%`;
      case "marg_rev": return `${n(v("_marg_rev"))}%`;
      case "margofe": return "—";
      case "cantidad": return n(v("cantidad_fraccion")) || "—";
      case "id_unid_med": return v("tipo_fraccion") || "—";
      case "id_fracciones": return v("es_fraccion") ? "sí" : "—";
      case "unid_factor": return n(v("cantidad_fraccion")) || "—";
      case "web": return v("visible_web") ? "sí" : "no";
      case "imagen": return v("imagen_url") ? <img src={String(v("imagen_url"))} alt="" className="size-8 rounded object-contain" /> : "—";
      case "id_seccion": return v("seccion") || "—";
      case "descripcion": return <span className="max-w-48 truncate block" title={String(v("descripcion") ?? "")}>{String(v("descripcion") ?? "") || "—"}</span>;
      case "precio_publico": return money(n(v("_precio_publico")));
      case "precio_reventa": return money(n(v("_precio_reventa")));
      case "precio_oferta": return n(v("_precio_oferta")) ? money(n(v("_precio_oferta"))) : "—";
      case "ean": return v("codigo_ean") || "—";
      case "ultima_modificacion": return fh(v("fecha_actualizacion"));
      case "usuario": return v("usuario_actualizacion") || "—";
      case "estado": return v("estado") === "ACTIVO" ? "sí" : "no";
      case "fecha_alta": return v("fecha_alta") ? f(v("fecha_alta")) : "—";
      case "borrar_editar": return (
        <span className="flex gap-2 whitespace-nowrap">
          <Link className="underline" href={`/panel/productos?q=${encodeURIComponent(String(v("codigo_interno") ?? ""))}`}>Editar</Link>
          <button className="underline text-red-600" onClick={() => borrar(x)}>Borrar</button>
        </span>
      );
      case "insumo": return v("es_insumo") ? "sí" : "no";
      default: return "—";
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold">Producto · vista nueva</h1>
          <p className="text-sm text-muted">Columnas según el armador del Laboratorio.</p>
        </div>
        <Link href="/panel/laboratorio/vistas" className="text-sm underline">Armar columnas →</Link>
      </div>
      {msg && <p className="rounded border border-line bg-panel p-2 text-sm">{msg}</p>}
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar producto o SKU…"
        className="w-full max-w-sm rounded-md border border-line bg-panel px-3 py-2 text-sm" />
      {cargandoCols || cargando ? <p className="text-sm text-muted">Cargando…</p>
      : columnas.length === 0 ? (
        <div className="rounded-xl border border-line bg-panel p-6 text-sm text-muted">
          No hay columnas activas. Elegí las columnas en el{" "}
          <Link href="/panel/laboratorio/vistas" className="underline">armador de vistas</Link> y Guardá.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-line bg-panel">
          <table className="w-full text-xs">
            <thead className="bg-hover/60"><tr>
              {columnas.map((k) => <th key={k} className="whitespace-nowrap p-2 text-left font-semibold text-muted">{defs.get(k)?.label ?? k}</th>)}
            </tr></thead>
            <tbody>
              {visibles.slice(0, 300).map((x, i) => (
                <tr key={i} className="border-t border-line hover:bg-hover/30">
                  {columnas.map((k) => <td key={k} className="whitespace-nowrap p-2 font-mono">{celda(k, x)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
          {visibles.length > 300 && <p className="p-2 text-xs text-muted">Mostrando 300 de {visibles.length} productos.</p>}
        </div>
      )}
    </div>
  );
}
