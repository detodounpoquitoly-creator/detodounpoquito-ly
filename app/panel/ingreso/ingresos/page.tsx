import { supabaseServer } from "@/lib/supabase/server";
import { traerTodo } from "@/lib/supabase/todo";
import { costoXDeRenglon } from "@/lib/costo-renglon";
import Link from "next/link";
import IngresosLista, { type FilaIngreso } from "./ingresos-lista";

// Subvista Ingresos: ítems de comprobantes que imputan stock con sentido Suma o Resta según la regla
// del proveedor + tipo (regla_impacto_proveedor.accion_stock, fuente única).
// Compara el costo X del comprobante (sin descuento, sin IVA) contra productos.costo_base (X):
// la misma regla que la revisión y Aprobar (lib/costo-renglon.ts). No se usa precios.costo_unitario (Total Y).
const DESCARTADOS = ["DESCARTADO", "IGNORAR"];

export default async function Ingresos() {
  const sb = await supabaseServer();

  const comps = await traerTodo((a, b) => sb.from("comprobantes_compra")
    .select("id_comprobante,tipo_comprobante,numero_comprobante,fecha_comprobante,fecha_registro,id_proveedor,proveedores(razon_social)")
    .eq("imputa_stock", true).order("id_comprobante").range(a, b));
  const reglas = await traerTodo((a, b) => sb.from("regla_impacto_proveedor")
    .select("id_proveedor,tipo_comprobante,accion_stock").order("id_proveedor").range(a, b));
  const accionStock = new Map(((reglas.data ?? []) as unknown as { id_proveedor: number; tipo_comprobante: string; accion_stock: string | null }[])
    .map((r) => [`${r.id_proveedor}|${r.tipo_comprobante}`, r.accion_stock]));
  const accionDe = (c: { id_proveedor: number; tipo_comprobante: string }) => accionStock.get(`${c.id_proveedor}|${c.tipo_comprobante}`);
  const compsConSentido = ((comps.data ?? []) as unknown as {
    id_comprobante: number; tipo_comprobante: string; numero_comprobante: string; fecha_comprobante: string; fecha_registro: string | null;
    id_proveedor: number; proveedores: { razon_social: string } | null;
  }[]).filter((c) => accionDe(c) === "suma" || accionDe(c) === "resta");
  const compPorId = new Map(compsConSentido.map((c) => [c.id_comprobante, c]));

  // Ítems de esos comprobantes, en tandas para no pasar el límite de la URL.
  const ids = [...compPorId.keys()];
  const items: {
    id_item: number; id_comprobante: number; cantidad: number | string; precio_unitario: number | string;
    descuento_pct?: number | string | null; importe_total?: number | string | null;
    iva_pct?: number | string | null; perc_iibb?: number | string | null; perc_iva?: number | string | null;
    factor_unidad?: number | string | null;
    id_producto: number | null; estado_coincidencia: string | null; descripcion_original: string | null;
  }[] = [];
  for (let i = 0; i < ids.length; i += 200) {
    const tanda = ids.slice(i, i + 200);
    const r = await traerTodo((a, b) => sb.from("items_compra")
      .select("id_item,id_comprobante,cantidad,precio_unitario,descuento_pct,importe_total,iva_pct,perc_iibb,perc_iva,factor_unidad,id_producto,estado_coincidencia,descripcion_original")
      .in("id_comprobante", tanda).order("id_item").range(a, b));
    items.push(...((r.data ?? []) as unknown as typeof items));
  }

  const prods = await traerTodo((a, b) => sb.from("productos").select("id_producto,nombre,costo_base").order("id_producto").range(a, b));
  const nombre = new Map(((prods.data ?? []) as unknown as { id_producto: number; nombre: string }[]).map((p) => [p.id_producto, p.nombre]));
  // Costo actual = X (productos.costo_base). Sin costo base no hay comparación.
  const costo = new Map(((prods.data ?? []) as unknown as { id_producto: number; costo_base: number | string | null }[])
    .map((p) => {
      const x = Number(p.costo_base);
      return [p.id_producto, x > 0 ? x : null] as const;
    }));

  // Resultado de stock por renglón: movimiento generado con la marca comprobante:id:item:id.
  const movs = await traerTodo((a, b) => sb.from("movimientos_stock")
    .select("referencia_id,cantidad,stock_resultante").eq("origen", "INGRESO")
    .like("referencia_id", "comprobante:%").order("id_movimiento").range(a, b));
  const movPorMarca = new Map(((movs.data ?? []) as unknown as { referencia_id: string; cantidad: number | string; stock_resultante: number | string }[])
    .map((m) => [m.referencia_id, m]));

  const filas: FilaIngreso[] = items
    .filter((it) => !DESCARTADOS.includes(it.estado_coincidencia ?? ""))
    .map((it): FilaIngreso => {
      const c = compPorId.get(it.id_comprobante)!;
      const precio = Number(it.precio_unitario);
      const x = costoXDeRenglon(it);
      const actual = it.id_producto != null ? costo.get(it.id_producto) ?? null : null;
      // Comparación en centavos para que 10.00 y 10.0000001 cuenten como igual (X contra costo base).
      const cmp: FilaIngreso["comparacion"] = actual == null || !(x > 0)
        ? null
        : Math.round(x * 100) > Math.round(actual * 100) ? "Mayor"
        : Math.round(x * 100) < Math.round(actual * 100) ? "Menor" : "Igual";
      return {
        id_item: it.id_item,
        id_comprobante: it.id_comprobante,
        numero: c.numero_comprobante,
        fecha: c.fecha_registro ?? c.fecha_comprobante,
        fecha_comprobante: c.fecha_comprobante,
        proveedor: c.proveedores?.razon_social ?? "—",
        producto: it.id_producto != null ? (nombre.get(it.id_producto) ?? `Producto ${it.id_producto}`) : null,
        descripcion: it.descripcion_original ?? "",
        id_producto: it.id_producto,
        cantidad: Number(it.cantidad),
        costo_unitario: precio,
        costo_x: x,
        descuento_pct: Number(it.descuento_pct ?? 0),
        importe: Number(it.importe_total ?? 0),
        iva_pct: Number(it.iva_pct ?? 21),
        iva: Math.round(Number(it.importe_total ?? 0) * Number(it.iva_pct ?? 21) / 100 * 100) / 100,
        perc_iibb: Number(it.perc_iibb ?? 0),
        perc_iva: Number(it.perc_iva ?? 0),
        total: Math.round((Number(it.importe_total ?? 0)
          + Number(it.importe_total ?? 0) * Number(it.iva_pct ?? 21) / 100
          + Number(it.perc_iibb ?? 0) + Number(it.perc_iva ?? 0)) * 100) / 100,
        stock_ingresado: movPorMarca.get(`comprobante:${it.id_comprobante}:item:${it.id_item}`)?.cantidad ?? null,
        stock_resultante: movPorMarca.get(`comprobante:${it.id_comprobante}:item:${it.id_item}`)?.stock_resultante ?? null,
        costo_actual: actual,
        comparacion: cmp,
        sentido: accionDe(c) === "resta" ? "Resta" : "Suma",
      };
    })
    .sort((a, b) => (a.fecha < b.fecha ? 1 : a.fecha > b.fecha ? -1 : b.id_item - a.id_item));

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-bold">Ingreso de mercadería</h1>
        <nav className="flex gap-2 text-sm">
          <Link href="/panel/ingreso" className="rounded-md border border-line bg-panel px-3 py-1.5 hover:bg-hover">Carga</Link>
          <span className="rounded-md border border-line bg-hover px-3 py-1.5 font-semibold">Ingresos</span>
        </nav>
      </div>
      <IngresosLista filas={filas} />
    </div>
  );
}
