import { redirect } from "next/navigation";
import { usuarioActual } from "@/lib/supabase/server";
import RevisionCliente from "./revision-cliente";
import ComprobantesCargados, { type CompCargado } from "./comprobantes-cargados";

export const dynamic = "force-dynamic";

export default async function RevisionPage() {
  const { user, rol, sb } = await usuarioActual();
  if (!user) redirect("/login");
  if (rol !== "administrador") redirect("/panel");

  const { data: archivos } = await sb
    .from("archivos_procesados")
    .select("id_archivo_drive, nombre, tipo_documento, numero_comprobante, fecha_documento, estado, id_proveedor, id_comprobante, fecha_registro, confianza, manuscrito")
    .eq("estado", "revision")
    .order("fecha_registro", { ascending: false });

  const { data: proveedores } = await sb
    .from("proveedores")
    .select("id_proveedor, razon_social, cuit")
    .ilike("estado", "activo")
    .order("razon_social");

  // Comprobantes cargados (estado CARGADO) con sus ítems. Si la columna nota_revision
  // todavía no existe (migración pendiente), se reintenta sin ella.
  const COMP = "id_comprobante, tipo_comprobante, numero_comprobante, fecha_comprobante, total_comprobante, id_proveedor, estado, proveedores(razon_social), items_compra(id_producto, estado_coincidencia)";
  type CompRaw = {
    id_comprobante: number; tipo_comprobante: string; numero_comprobante: string; fecha_comprobante: string;
    total_comprobante: string; id_proveedor: number; estado: string; nota_revision?: string | null;
    proveedores: { razon_social: string } | { razon_social: string }[] | null;
    items_compra: { id_producto: number; estado_coincidencia: string }[] | null;
  };
  type ReglaRaw = { id_proveedor: number; tipo_comprobante: string; accion_cta_cte: string | null; accion_stock: string | null };
  let res: { data: CompRaw[] | null; error: { message: string } | null } = await sb.from("comprobantes_compra").select(`${COMP}, nota_revision`).in("estado", ["CARGADO", "REVISAR"]).order("fecha_comprobante").order("numero_comprobante");
  if (res.error) res = await sb.from("comprobantes_compra").select(COMP).in("estado", ["CARGADO", "REVISAR"]).order("fecha_comprobante").order("numero_comprobante");

  // Acción de cuenta y stock por proveedor + tipo (regla_impacto_proveedor). Sin fila completa = falta acción.
  // Si no se pueden leer las acciones, no se afirma que falten: no se muestran formularios para no pisar acciones existentes.
  const { data: reglasRaw, error: errReglas } = await sb.from("regla_impacto_proveedor").select("id_proveedor, tipo_comprobante, accion_cta_cte, accion_stock");
  const accionesOk = !errReglas;
  const reglas: ReglaRaw[] = reglasRaw ?? [];
  const conAccion = new Set(
    reglas.filter((r) => r.accion_cta_cte && r.accion_stock).map((r) => `${r.id_proveedor}|${r.tipo_comprobante}`)
  );
  // Regla parcial: la fila existe pero solo tiene una de las dos acciones. Indica cuál falta.
  const parciales = new Map<string, "cuenta corriente" | "stock">();
  for (const r of reglas) {
    if (!!r.accion_cta_cte !== !!r.accion_stock) {
      parciales.set(`${r.id_proveedor}|${r.tipo_comprobante}`, r.accion_cta_cte ? "stock" : "cuenta corriente");
    }
  }

  const cargados: CompCargado[] = (res.data ?? []).map((c) => {
    const prov = Array.isArray(c.proveedores) ? c.proveedores[0] : c.proveedores;

    const items: any[] = c.items_compra ?? [];
    const clave = `${c.id_proveedor}|${c.tipo_comprobante}`;

    const items = c.items_compra ?? [];

    return {
      falta_accion: accionesOk && !conAccion.has(clave),
      regla_parcial_falta: accionesOk ? (parciales.get(clave) ?? null) : null,
      id_comprobante: c.id_comprobante,
      tipo_comprobante: c.tipo_comprobante,
      numero_comprobante: c.numero_comprobante,
      fecha_comprobante: c.fecha_comprobante,
      total_comprobante: c.total_comprobante,
      id_proveedor: c.id_proveedor,
      estado: c.estado,
      razon_social: prov?.razon_social ?? "—",
      nota_revision: c.nota_revision ?? null,
      items: items.length,
      sin_vincular: items.filter((i) => !i.id_producto && i.estado_coincidencia !== "DESCARTADO").length,
    };
  });

  return (
    <div className="space-y-8">
      <ComprobantesCargados comprobantes={cargados} errorAcciones={accionesOk ? null : "No se pudieron leer las acciones guardadas; edición de acciones deshabilitada."} />
      <RevisionCliente archivos={archivos ?? []} proveedores={proveedores ?? []} />
    </div>
  );
}
