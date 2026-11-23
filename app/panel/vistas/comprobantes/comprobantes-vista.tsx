"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { supabaseBrowser } from "@/lib/supabase/client";
import { CATALOGOS } from "@/lib/vistas-columnas";
import { useColumnas } from "@/lib/use-columnas";

type Fila = Record<string, unknown>;
const money = (v: unknown) => Number(v ?? 0).toLocaleString("es-AR", { style: "currency", currency: "ARS" });
const fecha = (v: unknown) => (v ? new Date(String(v)).toLocaleDateString("es-AR") : "—");
const fechaHora = (v: unknown) => (v ? new Date(String(v)).toLocaleString("es-AR") : "—");
const si = (v: unknown) => (v ? "Sí" : "No");

export default function ComprobantesVista({ rol }: { rol: string }) {
  const { columnas, cargando: cargandoCols } = useColumnas("comprobantes");
  const cols = columnas.filter((c) => c.visibilidad !== "privada" || rol === "administrador");
  const defs = useMemo(() => new Map(CATALOGOS.comprobantes.map((d) => [d.key, d])), []);
  const [filas, setFilas] = useState<Fila[]>([]);
  const [cargando, setCargando] = useState(true);
  const [q, setQ] = useState("");
  const [estado, setEstado] = useState("todos");
  const [tipo, setTipo] = useState("todos");

  useEffect(() => {
    (async () => {
      const sb = supabaseBrowser();
      const [c, p, it] = await Promise.all([
        sb.from("comprobantes_compra").select("*").order("id_comprobante", { ascending: false }).limit(1000),
        sb.from("proveedores").select("id_proveedor,razon_social,cuit"),
        sb.from("items_compra").select("id_comprobante,cantidad,precio_unitario,descuento_pct").gt("descuento_pct", 0).limit(20000),
      ]);
      const prov = new Map((p.data ?? []).map((x) => [Number(x.id_proveedor), x]));
      const desc = new Map<number, number>();
      for (const i of it.data ?? []) {
        const imp = Number(i.cantidad) * Number(i.precio_unitario) * Number(i.descuento_pct) / 100;
        desc.set(Number(i.id_comprobante), (desc.get(Number(i.id_comprobante)) ?? 0) + imp);
      }
      setFilas((c.data ?? []).map((x) => ({
        ...x,
        _prov: prov.get(Number(x.id_proveedor)),
        _descuento: desc.get(Number(x.id_comprobante)) ?? 0,
      })));
      setCargando(false);
    })();
  }, []);

  function celda(x: Fila, key: string): React.ReactNode {
    const pv = x._prov as { razon_social?: string; cuit?: string } | undefined;
    switch (key) {
      case "id_comprobante": return Number(x.id_comprobante);
      case "fecha": return fechaHora(x.fecha_registro);
      case "subtotal": return money(x.subtotal);
      case "fecha_comprobante": return fecha(x.fecha_comprobante);
      case "tipo": return String(x.tipo_comprobante ?? "—");
      // El número es el que trae el comprobante. Un ID del sistema (TRANSF-…, BORRADOR-…) no es un número: se muestra sin número.
      case "numero": return /^(BORRADOR|TRANSF)-/.test(String(x.numero_comprobante ?? "")) ? <span className="text-muted" title={`ID del sistema: ${String(x.numero_comprobante)}`}>sin número</span> : String(x.numero_comprobante ?? "—");
      case "proveedor": return pv?.razon_social ?? "—";
      case "cuit": return pv?.cuit ?? "—";
      case "descuento": return money(x._descuento);
      case "iva": return money(x.total_iva);
      case "perc_iibb": return money(x.perc_iibb);
      case "perc_iva": return money(x.perc_iva);
      case "total": return money(x.total_comprobante);
      case "efecto_cta": return si(x.imputa_cta_cte);
      case "efecto_sto": return si(x.imputa_stock);
      case "efecto_cto": return si(x.imputa_costo);
      case "nota": return <span className="block max-w-48 truncate" title={String(x.nota_revision ?? "")}>{String(x.nota_revision ?? "") || "—"}</span>;
      case "estado": return String(x.estado ?? "—");
      case "fecha_modificacion": return fechaHora(x.fecha_modificacion ?? x.fecha_aprobacion ?? x.fecha_registro);
      case "usuario": return String(x.usuario_modificacion ?? x.aprobado_por ?? x.usuario_responsable ?? "—");
      default: return "—";
    }
  }

  const estados = [...new Set(filas.map((x) => String(x.estado ?? "")).filter(Boolean))];
  const tipos = [...new Set(filas.map((x) => String(x.tipo_comprobante ?? "")).filter(Boolean))];
  const ql = q.toLowerCase();
  const visibles = filas.filter((x) => {
    const pv = x._prov as { razon_social?: string; cuit?: string } | undefined;
    if (estado !== "todos" && x.estado !== estado) return false;
    if (tipo !== "todos" && x.tipo_comprobante !== tipo) return false;
    return !ql || String(x.numero_comprobante ?? "").toLowerCase().includes(ql)
      || String(pv?.razon_social ?? "").toLowerCase().includes(ql) || String(pv?.cuit ?? "").includes(ql);
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold">Comprobantes · vista nueva</h1>
          <p className="text-sm text-muted">Columnas según el armador del Laboratorio.</p>
        </div>
        <Link href="/panel/laboratorio/vistas" className="text-sm underline">Armar columnas →</Link>
      </div>
      <div className="flex flex-wrap gap-2">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar número, proveedor o CUIT…"
          className="w-full max-w-sm rounded-md border border-line bg-panel px-3 py-2 text-sm" />
        <select value={estado} onChange={(e) => setEstado(e.target.value)} className="rounded-md border border-line bg-panel px-2 py-2 text-sm">
          <option value="todos">Todos los estados</option>
          {estados.map((e) => <option key={e} value={e}>{e}</option>)}
        </select>
        <select value={tipo} onChange={(e) => setTipo(e.target.value)} className="rounded-md border border-line bg-panel px-2 py-2 text-sm">
          <option value="todos">Todos los tipos</option>
          {tipos.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
      </div>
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
                <tr key={Number(x.id_comprobante)} className="border-t border-line hover:bg-hover/30">
                  {cols.map((c) => <td key={c.key} className="whitespace-nowrap p-2 font-mono">{celda(x, c.key)}</td>)}
                  <td className="p-2"><Link className="underline" href={`/panel/ingreso/revision/${Number(x.id_comprobante)}`}>Abrir</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
