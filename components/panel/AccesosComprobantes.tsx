import Link from "next/link";
import { ClipboardList, AlertCircle } from "lucide-react";
import { usuarioActual } from "@/lib/supabase/server";

// Accesos a Mapeo de ítems y Revisión de comprobantes desde Compras e Ingreso, con lo que queda pendiente en cada uno.
// Las dos pantallas son solo del administrador: a los vendedores no se les muestra nada.
export default async function AccesosComprobantes() {
  const { sb, rol } = await usuarioActual();
  if (rol !== "administrador") return null;
  const cuenta = { count: "exact", head: true } as const;
  const [pend, crear, comps, archs] = await Promise.all([
    sb.from("items_compra").select("id_item", cuenta).is("id_producto", null)
      .or("estado_coincidencia.is.null,estado_coincidencia.not.in.(CREAR_NUEVO,IGNORAR,DESCARTADO)"),
    sb.from("items_compra").select("id_item", cuenta).is("id_producto", null).eq("estado_coincidencia", "CREAR_NUEVO"),
    sb.from("comprobantes_compra").select("id_comprobante", cuenta).in("estado", ["CARGADO", "REVISAR"]),
    sb.from("archivos_procesados").select("id_archivo_drive", cuenta).eq("estado", "revision"),
  ]);
  const n = (r: { count: number | null }) => r.count ?? 0;
  const chip = (cant: number, txt: string) => (
    <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${cant ? "bg-accent/10 text-accent" : "bg-hover text-muted"}`}>{cant} {txt}</span>
  );
  const link = "flex items-center gap-2 rounded-lg border border-line bg-panel px-3 py-2 text-sm font-semibold hover:bg-hover";
  return (
    <div className="mb-4 flex flex-wrap gap-2">
      <Link href="/panel/mapeo" className={link}>
        <ClipboardList size={16} />Mapeo de ítems {chip(n(pend), "pendientes")}{n(crear) > 0 && chip(n(crear), "para crear")}
      </Link>
      <Link href="/panel/revision" className={link}>
        <AlertCircle size={16} />Revisión de comprobantes {chip(n(comps), "en revisión")}{n(archs) > 0 && chip(n(archs), "archivos sin comprobante")}
      </Link>
    </div>
  );
}
