import { redirect } from "next/navigation";
import { usuarioActual } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const money = (n: number) =>
  n.toLocaleString("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 });

const fechaCorta = (f: string) => {
  const [y, m, d] = (f || "").slice(0, 10).split("-");
  return y && m && d ? `${d}/${m}/${y}` : "—";
};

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
  tipo_cambio: "AUMENTO" | "DISMINUCION" | "SIN_CAMBIO";
};

export default async function CostosPage() {
  const { user, rol, sb } = await usuarioActual();
  if (!user) redirect("/login");
  if (rol !== "administrador") redirect("/panel");

  // Una sola query: último y penúltimo precio por producto+proveedor
  // usando DISTINCT ON y subquery para los dos registros más recientes
  const { data: rawCostos, error } = await sb.rpc("costos_ultimos_cambios");

  // fallback: si el RPC no existe, usar la tabla directamente
  let cambios: CambioReciente[] = [];

  if (!error && rawCostos) {
    cambios = (rawCostos as {
      id_producto: number; nombre_producto: string; id_proveedor: number; razon_social: string;
      precio_actual: number | string; precio_anterior: number | string | null; fecha_anterior: string | null; fecha_actual: string;
    }[]).map((r) => {
      const diferencia = Number(r.precio_actual) - (r.precio_anterior != null ? Number(r.precio_anterior) : Number(r.precio_actual));
      const pct = r.precio_anterior != null && Number(r.precio_anterior) > 0
        ? (diferencia / Number(r.precio_anterior)) * 100
        : 0;
      return {
        id_producto: r.id_producto,
        nombre_producto: r.nombre_producto,
        id_proveedor: r.id_proveedor,
        razon_social: r.razon_social,
        precio_anterior: r.precio_anterior != null ? Number(r.precio_anterior) : null,
        precio_actual: Number(r.precio_actual),
        fecha_anterior: r.fecha_anterior ?? null,
        fecha_actual: r.fecha_actual,
        diferencia,
        pct_cambio: pct,
        tipo_cambio: diferencia > 0 ? "AUMENTO" : diferencia < 0 ? "DISMINUCION" : "SIN_CAMBIO",
      } as CambioReciente;
    });
  } else {
    // Fallback directo: obtener todos los registros de historial y procesar
    const { data: historial } = await sb
      .from("historial_costos_producto")
      .select(`
        id_producto, id_proveedor,
        precio_unitario, fecha_documento,
        productos!inner(nombre),
        proveedores!inner(razon_social)
      `)
      .order("fecha_documento", { ascending: false })
      .limit(500);

    if (historial) {
      // Agrupar por id_producto + id_proveedor, tomar los 2 más recientes
      const grupos = new Map<string, typeof historial>();
      for (const h of historial) {
        const k = `${h.id_producto}__${h.id_proveedor}`;
        if (!grupos.has(k)) grupos.set(k, []);
        const g = grupos.get(k)!;
        if (g.length < 2) g.push(h);
      }

      for (const [, registros] of grupos) {
        const actual = registros[0];
        const anterior = registros[1] ?? null;
        const prodNombre = Array.isArray(actual.productos) ? actual.productos[0]?.nombre : (actual.productos as { nombre?: string } | null)?.nombre;
        const provNombre = Array.isArray(actual.proveedores) ? actual.proveedores[0]?.razon_social : (actual.proveedores as { razon_social?: string } | null)?.razon_social;
        const precioActual = Number(actual.precio_unitario);
        const precioAnterior = anterior ? Number(anterior.precio_unitario) : null;
        const diferencia = precioActual - (precioAnterior ?? precioActual);
        const pct = precioAnterior && precioAnterior > 0 ? (diferencia / precioAnterior) * 100 : 0;

        cambios.push({
          id_producto: actual.id_producto,
          nombre_producto: prodNombre ?? "—",
          id_proveedor: actual.id_proveedor,
          razon_social: provNombre ?? "—",
          precio_anterior: precioAnterior,
          precio_actual: precioActual,
          fecha_anterior: anterior?.fecha_documento ?? null,
          fecha_actual: actual.fecha_documento,
          diferencia,
          pct_cambio: pct,
          tipo_cambio: diferencia > 0 ? "AUMENTO" : diferencia < 0 ? "DISMINUCION" : "SIN_CAMBIO",
        });
      }
    }
  }

  // Solo mostrar los que tienen cambio real (precio diferente al anterior)
  const conCambio = cambios.filter((c) => c.tipo_cambio !== "SIN_CAMBIO" && c.precio_anterior !== null);
  const sinHistorialAnterior = cambios.filter((c) => c.precio_anterior === null);
  const aumentos = conCambio.filter((c) => c.tipo_cambio === "AUMENTO").sort((a, b) => b.pct_cambio - a.pct_cambio);
  const disminuciones = conCambio.filter((c) => c.tipo_cambio === "DISMINUCION").sort((a, b) => a.pct_cambio - b.pct_cambio);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold">Análisis de costos</h1>
        <p className="text-sm text-muted mt-0.5">
          Comparación último vs penúltimo comprobante por producto · {cambios.length} productos con historial
        </p>
      </div>

      {/* Resumen */}
      <div className="grid grid-cols-3 gap-4">
        <div className="rounded-lg border border-line bg-panel p-4">
          <p className="text-xs text-muted font-semibold uppercase tracking-wide">Con cambio</p>
          <p className="text-2xl font-bold mt-2">{conCambio.length}</p>
        </div>
        <div className="rounded-lg border border-red-500/20 bg-red-500/5 p-4">
          <p className="text-xs font-semibold text-red-600 uppercase tracking-wide">Aumentos</p>
          <p className="text-2xl font-bold text-red-600 mt-2">{aumentos.length}</p>
        </div>
        <div className="rounded-lg border border-green-500/20 bg-green-500/5 p-4">
          <p className="text-xs font-semibold text-green-600 uppercase tracking-wide">Bajas</p>
          <p className="text-2xl font-bold text-green-600 mt-2">{disminuciones.length}</p>
        </div>
      </div>

      {/* Aumentos */}
      {aumentos.length > 0 && (
        <div className="space-y-2">
          <h2 className="text-sm font-semibold text-red-600 uppercase tracking-wide">
            ⬆ {aumentos.length} aumentos
          </h2>
          {aumentos.map((c) => (
            <FilaCambio key={`${c.id_producto}-${c.id_proveedor}`} c={c} />
          ))}
        </div>
      )}

      {/* Disminuciones */}
      {disminuciones.length > 0 && (
        <div className="space-y-2">
          <h2 className="text-sm font-semibold text-green-600 uppercase tracking-wide">
            ⬇ {disminuciones.length} bajas
          </h2>
          {disminuciones.map((c) => (
            <FilaCambio key={`${c.id_producto}-${c.id_proveedor}`} c={c} />
          ))}
        </div>
      )}

      {/* Solo tienen un registro (sin comparación) */}
      {sinHistorialAnterior.length > 0 && (
        <div className="space-y-2">
          <h2 className="text-sm font-semibold text-muted uppercase tracking-wide">
            Primer registro · sin comparación ({sinHistorialAnterior.length})
          </h2>
          <div className="rounded-lg border border-line bg-panel divide-y divide-line">
            {sinHistorialAnterior.map((c) => (
              <div key={`${c.id_producto}-${c.id_proveedor}`} className="flex flex-wrap justify-between items-center px-4 py-2 gap-2">
                <div>
                  <p className="text-sm font-medium">{c.nombre_producto}</p>
                  <p className="text-xs text-muted">{c.razon_social} · {fechaCorta(c.fecha_actual)}</p>
                </div>
                <p className="text-sm font-semibold">{money(c.precio_actual)}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {cambios.length === 0 && (
        <div className="rounded-lg border border-line p-8 text-center text-muted text-sm">
          ✓ No hay historial de costos registrado todavía
        </div>
      )}
    </div>
  );
}

function FilaCambio({ c }: { c: CambioReciente }) {
  const esAumento = c.tipo_cambio === "AUMENTO";
  const colorBorder = esAumento ? "border-red-500/20" : "border-green-500/20";
  const colorPct = esAumento ? "text-red-600" : "text-green-600";
  const signo = esAumento ? "+" : "";

  return (
    <div className={`rounded-lg border ${colorBorder} bg-panel p-4`}>
      <div className="flex flex-wrap justify-between gap-3 items-start">
        <div>
          <p className="font-semibold text-sm">{c.nombre_producto}</p>
          <p className="text-xs text-muted">{c.razon_social}</p>
        </div>
        <div className="text-right shrink-0">
          <p className={`text-sm font-bold ${colorPct}`}>
            {signo}{money(Math.abs(c.diferencia))}
          </p>
          <p className={`text-xs ${colorPct}`}>
            {signo}{c.pct_cambio.toFixed(1)}%
          </p>
        </div>
      </div>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
        <span>Anterior: {c.precio_anterior != null ? money(c.precio_anterior) : "—"} ({fechaCorta(c.fecha_anterior ?? "")})</span>
        <span>·</span>
        <span>Actual: {money(c.precio_actual)} ({fechaCorta(c.fecha_actual)})</span>
      </div>
    </div>
  );
}
