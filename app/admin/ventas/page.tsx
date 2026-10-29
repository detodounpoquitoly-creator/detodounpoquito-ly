import Link from "next/link";
import { supabaseServer } from "@/lib/supabase/server";

const money = (n: number) =>
  Number(n).toLocaleString("es-AR", {
    style: "currency",
    currency: "ARS",
    maximumFractionDigits: 2,
  });

const ESTADOS: Record<string, { label: string; color: string }> = {
  PENDIENTE: { label: "Pendiente", color: "bg-yellow-100 text-yellow-800" },
  PAGADO: { label: "Pagado", color: "bg-green-100 text-green-800" },
  ENVIADO: { label: "Enviado", color: "bg-blue-100 text-blue-800" },
  ENTREGADO: { label: "Entregado", color: "bg-emerald-100 text-emerald-800" },
  CANCELADO: { label: "Cancelado", color: "bg-red-100 text-red-800" },
};

type Venta = {
  id_venta: number;
  id_usuario: string;
  created_at: string;
  estado: string;
  total: number;
  items: Array<{
    id_producto: number;
    cantidad: number;
    precio_unitario: number;
    nombre?: string;
  }>;
  direccion: string | null;
  notas: string | null;
};

export default async function AdminVentas() {
  const sb = await supabaseServer();

  // Obtener todas las ventas (solo admin puede ver esto)
  const { data: ventas, error } = await sb
    .from("ventas")
    .select("*")
    .eq("canal", "WEB")
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) {
    return (
      <div className="p-6">
        <h1 className="mb-4 text-2xl font-bold">Pedidos Web</h1>
        <p className="text-red-600">Error al cargar pedidos: {error.message}</p>
      </div>
    );
  }

  const ventasList = (ventas ?? []) as Venta[];
  const totales = {
    pendientes: ventasList.filter((v) => v.estado === "PENDIENTE").length,
    pagados: ventasList.filter((v) => v.estado === "PAGADO").length,
    entregados: ventasList.filter((v) => v.estado === "ENTREGADO").length,
    total: ventasList.reduce((sum, v) => sum + v.total, 0),
  };

  return (
    <div className="space-y-6 p-6">
      <div>
        <h1 className="mb-4 text-2xl font-bold">Pedidos Web</h1>
        <p className="text-sm text-muted">
          Total: {ventasList.length} pedidos | Ingreso: {money(totales.total)}
        </p>
      </div>

      {/* Resumen rápido */}
      <div className="grid gap-4 md:grid-cols-4">
        <div className="rounded-lg border border-line bg-panel p-4">
          <p className="text-xs text-muted">Pendientes de pago</p>
          <p className="text-2xl font-bold text-accent">{totales.pendientes}</p>
        </div>
        <div className="rounded-lg border border-line bg-panel p-4">
          <p className="text-xs text-muted">Pagados</p>
          <p className="text-2xl font-bold text-green-600">{totales.pagados}</p>
        </div>
        <div className="rounded-lg border border-line bg-panel p-4">
          <p className="text-xs text-muted">Entregados</p>
          <p className="text-2xl font-bold text-emerald-600">
            {totales.entregados}
          </p>
        </div>
        <div className="rounded-lg border border-line bg-panel p-4">
          <p className="text-xs text-muted">Ingresos</p>
          <p className="text-xl font-bold">{money(totales.total)}</p>
        </div>
      </div>

      {/* Tabla de pedidos */}
      <div className="overflow-x-auto rounded-lg border border-line">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-line bg-panel">
              <th className="px-4 py-3 text-left font-semibold">ID</th>
              <th className="px-4 py-3 text-left font-semibold">Fecha</th>
              <th className="px-4 py-3 text-left font-semibold">Cliente</th>
              <th className="px-4 py-3 text-left font-semibold">Productos</th>
              <th className="px-4 py-3 text-right font-semibold">Total</th>
              <th className="px-4 py-3 text-left font-semibold">Estado</th>
              <th className="px-4 py-3 text-left font-semibold">Dirección</th>
            </tr>
          </thead>
          <tbody>
            {ventasList.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-muted">
                  No hay pedidos aún
                </td>
              </tr>
            ) : (
              ventasList.map((v) => {
                const estado = ESTADOS[v.estado] || {
                  label: v.estado,
                  color: "bg-gray-100 text-gray-800",
                };
                return (
                  <tr
                    key={v.id_venta}
                    className="border-b border-line hover:bg-panel/50"
                  >
                    <td className="px-4 py-3 font-mono font-semibold">
                      #{v.id_venta}
                    </td>
                    <td className="px-4 py-3 text-xs text-muted">
                      {new Date(v.created_at).toLocaleString("es-AR", {
                        year: "numeric",
                        month: "2-digit",
                        day: "2-digit",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </td>
                    <td className="px-4 py-3 text-xs text-muted">
                      {v.id_usuario.slice(0, 8)}...
                    </td>
                    <td className="px-4 py-3">
                      <span className="inline-block rounded bg-bg px-2 py-1 text-xs">
                        {v.items?.length || 0} items
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-semibold">
                      {money(v.total)}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-block rounded px-2 py-1 text-xs font-semibold ${estado.color}`}
                      >
                        {estado.label}
                      </span>
                    </td>
                    <td className="max-w-xs px-4 py-3 text-xs text-muted">
                      {v.direccion || "—"}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Link a panel principal */}
      <div className="text-center text-sm text-muted">
        <Link href="/panel" className="text-accent hover:underline">
          ← Volver a panel
        </Link>
      </div>
    </div>
  );
}
