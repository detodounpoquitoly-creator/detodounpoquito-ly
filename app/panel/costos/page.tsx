import { redirect } from "next/navigation";
import { usuarioActual } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

type CambioReciente = {
  id_producto: number;
  nombre_producto: string;
  id_proveedor: number;
  razon_social: string;
  precio_anterior: number | null;
  precio_actual: number;
  fecha_anterior: string | null;
  fecha_actual: string;
  diferencia: number;
  pct_cambio: number;
  tipo_cambio: "AUMENTO" | "DISMINUCION";
};

export default async function CostosPage() {
  const { user, rol, sb } = await usuarioActual();
  if (!user) redirect("/login");
  if (rol !== "administrador") redirect("/panel");

  // Obtener últimos cambios de precio por producto/proveedor
  const { data: cambios } = await sb.rpc("obtener_cambios_recientes_costos", {
    dias_atras: 30,
  }).limit(100);

  const datosFormato = (cambios ?? []).map((c: any) => ({
    ...c,
    tipo_cambio: c.precio_actual > (c.precio_anterior || c.precio_actual) ? "AUMENTO" : "DISMINUCION",
  })) as CambioReciente[];

  const aumentos = datosFormato.filter((c) => c.tipo_cambio === "AUMENTO");
  const disminuciones = datosFormato.filter((c) => c.tipo_cambio === "DISMINUCION");

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold">Análisis de costos</h1>
        <p className="text-sm text-muted mt-0.5">
          Últimos cambios en precios de compra por proveedor (últimos 30 días)
        </p>
      </div>

      {/* Resumen */}
      <div className="grid grid-cols-3 gap-4">
        <div className="rounded-lg border border-line bg-panel p-4">
          <p className="text-xs text-muted font-semibold">TOTAL CAMBIOS</p>
          <p className="text-2xl font-bold mt-2">{datosFormato.length}</p>
        </div>
        <div className="rounded-lg border border-red-500/20 bg-red-500/5 p-4">
          <p className="text-xs font-semibold text-red-600">AUMENTOS</p>
          <p className="text-2xl font-bold text-red-600 mt-2">{aumentos.length}</p>
        </div>
        <div className="rounded-lg border border-green-500/20 bg-green-500/5 p-4">
          <p className="text-xs font-semibold text-green-600">DISMINUCIONES</p>
          <p className="text-2xl font-bold text-green-600 mt-2">{disminuciones.length}</p>
        </div>
      </div>

      {/* Aumentos */}
      {aumentos.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <span className="px-2 py-1 rounded text-xs font-semibold bg-red-500/10 text-red-600">
              ⬆️ {aumentos.length} AUMENTOS
            </span>
          </div>
          {aumentos.map((c) => (
            <div key={`${c.id_producto}-${c.id_proveedor}`} className="rounded-lg border border-red-500/20 bg-panel p-4">
              <div className="flex flex-wrap justify-between gap-3 items-start">
                <div>
                  <p className="font-semibold">{c.nombre_producto}</p>
                  <p className="text-sm text-muted">{c.razon_social}</p>
                </div>
                <div className="text-right">
                  <p className="text-sm font-semibold text-red-600">
                    +${c.precio_anterior ? (c.precio_actual - c.precio_anterior).toFixed(2) : "N/A"}
                  </p>
                  <p className="text-xs text-muted">
                    {c.pct_cambio > 0 ? "+" : ""}{c.pct_cambio.toFixed(1)}%
                  </p>
                </div>
              </div>
              <div className="mt-2 flex gap-4 text-xs text-muted">
                <span>Anterior: ${c.precio_anterior?.toFixed(2) || "—"}</span>
                <span>•</span>
                <span>Actual: ${c.precio_actual.toFixed(2)}</span>
                <span>•</span>
                <span>{c.fecha_actual}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Disminuciones */}
      {disminuciones.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <span className="px-2 py-1 rounded text-xs font-semibold bg-green-500/10 text-green-600">
              ⬇️ {disminuciones.length} DISMINUCIONES
            </span>
          </div>
          {disminuciones.map((c) => (
            <div key={`${c.id_producto}-${c.id_proveedor}`} className="rounded-lg border border-green-500/20 bg-panel p-4">
              <div className="flex flex-wrap justify-between gap-3 items-start">
                <div>
                  <p className="font-semibold">{c.nombre_producto}</p>
                  <p className="text-sm text-muted">{c.razon_social}</p>
                </div>
                <div className="text-right">
                  <p className="text-sm font-semibold text-green-600">
                    ${(c.precio_anterior ? c.precio_anterior - c.precio_actual : 0).toFixed(2)}
                  </p>
                  <p className="text-xs text-muted">
                    {c.pct_cambio.toFixed(1)}%
                  </p>
                </div>
              </div>
              <div className="mt-2 flex gap-4 text-xs text-muted">
                <span>Anterior: ${c.precio_anterior?.toFixed(2) || "—"}</span>
                <span>•</span>
                <span>Actual: ${c.precio_actual.toFixed(2)}</span>
                <span>•</span>
                <span>{c.fecha_actual}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {datosFormato.length === 0 && (
        <div className="rounded-lg border border-line p-8 text-center text-muted text-sm">
          ✓ No hay cambios en costos en los últimos 30 días
        </div>
      )}
    </div>
  );
}
