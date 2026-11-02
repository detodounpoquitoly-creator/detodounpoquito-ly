import Link from "next/link";
import { supabaseServer } from "@/lib/supabase/server";
import { redirect } from "next/navigation";

export const metadata = {
  title: "Drive",
  description: "Comprobantes recibidos y listas de precios: estado, pendientes de mapeo e ítems mapeados",
};

type Comp = {
  id_comprobante: number;
  tipo_comprobante: string;
  numero_comprobante: string;
  fecha_comprobante: string;
  total_comprobante: number | string;
  estado: string;
  proveedores: { razon_social: string } | null;
};

type Item = {
  id_item: number;
  descripcion_original: string | null;
  codigo_proveedor: string | null;
  importe_total: number | string;
  estado_coincidencia: string;
  id_producto: number | null;
  comprobantes_compra: {
    numero_comprobante: string;
    fecha_comprobante: string;
    proveedores: { razon_social: string } | null;
  } | null;
};

const MAPEADOS = ["COINCIDE", "MANUAL"];
const DESCARTADOS = ["DESCARTADO", "IGNORAR"];

const money = (n: number | string) =>
  Number(n).toLocaleString("es-AR", { style: "currency", currency: "ARS" });
const fecha = (f: string) => new Date(f + "T00:00:00").toLocaleDateString("es-AR");

export default async function DrivePage() {
  const sb = await supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) redirect("/login");

  const [compsRes, itemsRes] = await Promise.all([
    sb.from("comprobantes_compra")
      .select("id_comprobante,tipo_comprobante,numero_comprobante,fecha_comprobante,total_comprobante,estado,proveedores(razon_social)")
      .order("fecha_comprobante", { ascending: false })
      .order("id_comprobante", { ascending: false })
      .limit(5000),
    sb.from("items_compra")
      .select("id_item,descripcion_original,codigo_proveedor,importe_total,estado_coincidencia,id_producto,comprobantes_compra!inner(numero_comprobante,fecha_comprobante,proveedores(razon_social))")
      .order("id_item", { ascending: false })
      .limit(5000),
  ]);

  const comps = (compsRes.data ?? []) as unknown as Comp[];
  const items = (itemsRes.data ?? []) as unknown as Item[];

  const pendientes = items.filter((i) => i.estado_coincidencia === "SIN_COINCIDENCIA");
  const mapeados = items.filter((i) => MAPEADOS.includes(i.estado_coincidencia));
  const descartados = items.filter((i) => DESCARTADOS.includes(i.estado_coincidencia));

  // Nombre de producto para los ítems mapeados (consulta aparte, sin join)
  const idsProd = [...new Set(mapeados.map((i) => i.id_producto).filter((x): x is number => x != null))];
  const { data: prods } = idsProd.length
    ? await sb.from("productos").select("id_producto,nombre").in("id_producto", idsProd)
    : { data: [] as { id_producto: number; nombre: string }[] };
  const nombreProd = new Map((prods ?? []).map((p) => [p.id_producto, p.nombre]));

  const compsPorEstado = comps.reduce<Record<string, number>>((acc, c) => {
    acc[c.estado] = (acc[c.estado] ?? 0) + 1;
    return acc;
  }, {});

  const card = "rounded-lg border border-line bg-panel p-4";
  const titulo = "text-sm font-semibold text-muted";
  const th = "p-2 text-left text-xs font-semibold text-muted";
  const td = "p-2 text-sm";

  return (
    <div className="space-y-5 p-4">
      <h1 className="text-2xl font-semibold">Drive</h1>

      {/* Resumen */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className={card}>
          <p className={titulo}>Comprobantes aprobados</p>
          <p className="mt-1 text-2xl font-semibold">{compsPorEstado["APROBADO"] ?? 0}</p>
          <p className="text-xs text-muted">{compsPorEstado["ANULADO"] ?? 0} anulados</p>
        </div>
        <div className={card}>
          <p className={titulo}>Ítems mapeados</p>
          <p className="mt-1 text-2xl font-semibold">{mapeados.length}</p>
          <p className="text-xs text-muted">Coinciden o vinculados a mano</p>
        </div>
        <div className={card}>
          <p className={titulo}>Descartados</p>
          <p className="mt-1 text-2xl font-semibold">{descartados.length}</p>
          <p className="text-xs text-muted">Ignorados o descartados</p>
        </div>
        <div className={card}>
          <p className={titulo}>Pendientes de mapear</p>
          <p className={`mt-1 text-2xl font-semibold ${pendientes.length ? "text-accent" : ""}`}>{pendientes.length}</p>
          <Link href="/panel/mapeo" className="text-xs underline">Ir a mapeo</Link>
        </div>
      </div>

      {/* Pendientes */}
      <section className={card}>
        <p className={titulo}>Pendientes de mapear</p>
        {pendientes.length === 0 ? (
          <p className="mt-2 text-sm text-muted">No hay ítems pendientes.</p>
        ) : (
          <div className="mt-2 overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr>
                  <th className={th}>Fecha</th>
                  <th className={th}>Proveedor</th>
                  <th className={th}>Descripción</th>
                  <th className={th}>Importe</th>
                  <th className={th}></th>
                </tr>
              </thead>
              <tbody>
                {pendientes.slice(0, 100).map((i) => (
                  <tr key={i.id_item} className="border-t border-line">
                    <td className={td}>{i.comprobantes_compra ? fecha(i.comprobantes_compra.fecha_comprobante) : "—"}</td>
                    <td className={td}>{i.comprobantes_compra?.proveedores?.razon_social ?? "—"}</td>
                    <td className={td}>{i.descripcion_original ?? i.codigo_proveedor ?? "—"}</td>
                    <td className={`${td} text-right font-mono`}>{money(i.importe_total)}</td>
                    <td className={td}><Link href="/panel/mapeo" className="underline">Mapear</Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Mapeados */}
      <section className={card}>
        <p className={titulo}>Ítems mapeados (últimos 100)</p>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr>
                <th className={th}>Fecha</th>
                <th className={th}>Proveedor</th>
                <th className={th}>Descripción</th>
                <th className={th}>Producto</th>
                <th className={th}>Estado</th>
              </tr>
            </thead>
            <tbody>
              {mapeados.slice(0, 100).map((i) => (
                <tr key={i.id_item} className="border-t border-line">
                  <td className={td}>{i.comprobantes_compra ? fecha(i.comprobantes_compra.fecha_comprobante) : "—"}</td>
                  <td className={td}>{i.comprobantes_compra?.proveedores?.razon_social ?? "—"}</td>
                  <td className={td}>{i.descripcion_original ?? i.codigo_proveedor ?? "—"}</td>
                  <td className={td}>{i.id_producto ? (nombreProd.get(i.id_producto) ?? `#${i.id_producto}`) : "—"}</td>
                  <td className={td}>{i.estado_coincidencia === "MANUAL" ? "Vinculado a mano" : "Coincide"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Comprobantes */}
      <section className={card}>
        <p className={titulo}>Comprobantes por estado (últimos 100)</p>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr>
                <th className={th}>Fecha</th>
                <th className={th}>Proveedor</th>
                <th className={th}>Tipo</th>
                <th className={th}>Número</th>
                <th className={th}>Estado</th>
                <th className={`${th} text-right`}>Total</th>
              </tr>
            </thead>
            <tbody>
              {comps.slice(0, 100).map((c) => (
                <tr key={c.id_comprobante} className="border-t border-line">
                  <td className={td}>{fecha(c.fecha_comprobante)}</td>
                  <td className={td}>{c.proveedores?.razon_social ?? "—"}</td>
                  <td className={td}>{c.tipo_comprobante.replace(/_/g, " ")}</td>
                  <td className={`${td} font-mono`}>{c.numero_comprobante}</td>
                  <td className={td}>{c.estado}</td>
                  <td className={`${td} text-right font-mono`}>{money(c.total_comprobante)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
