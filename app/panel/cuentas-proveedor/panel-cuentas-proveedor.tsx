"use client";

import { useState, useEffect } from "react";

interface Proveedor {
  id_proveedor: number;
  nombre_proveedor: string;
  saldo_deuda: number;
  fecha_ultima_transaccion: string | null;
}

interface Movimiento {
  id_movimiento: number;
  fecha_operacion: string;
  tipo: string;
  importe: number;
  es_credito: boolean;
  concepto: string;
  usuario_responsable: string;
}

interface SaldosResponse {
  total: number;
  saldos: Proveedor[];
  timestamp: string;
}

interface MovimientosResponse {
  total: number;
  movimientos: Movimiento[];
}

export default function CuentasProveedorPage() {
  const [proveedores, setProveedores] = useState<Proveedor[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Modal movimientos
  const [showMovimientosModal, setShowMovimientosModal] = useState(false);
  const [selectedProveedor, setSelectedProveedor] = useState<Proveedor | null>(null);
  const [movimientos, setMovimientos] = useState<Movimiento[]>([]);
  const [movimientosLoading, setMovimientosLoading] = useState(false);

  // Modal registrar pago
  const [showPagoModal, setShowPagoModal] = useState(false);
  const [pagoForm, setPagoForm] = useState({
    id_proveedor: 0,
    importe: 0,
    tipo: "PAGO",
    concepto: "",
  });
  const [pagoLoading, setPagoLoading] = useState(false);
  const [pagoError, setPagoError] = useState<string | null>(null);

  const cargarSaldos = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/cuentas-proveedor/saldos");
      if (!res.ok) throw new Error(`Error ${res.status}`);
      const data: SaldosResponse = await res.json();
      setProveedores(data.saldos);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error desconocido");
    } finally {
      setLoading(false);
    }
  };

  const cargarMovimientos = async (idProveedor: number) => {
    setMovimientosLoading(true);
    try {
      const res = await fetch(
        `/api/admin/cuentas-proveedor/movimientos?id_proveedor=${idProveedor}&limit=50`
      );
      if (!res.ok) throw new Error(`Error ${res.status}`);
      const data: MovimientosResponse = await res.json();
      setMovimientos(data.movimientos);
    } catch (err) {
      console.error("Error cargando movimientos:", err);
    } finally {
      setMovimientosLoading(false);
    }
  };

  const registrarPago = async () => {
    if (!pagoForm.importe || !pagoForm.concepto) {
      setPagoError("Completa importe y concepto");
      return;
    }
    setPagoLoading(true);
    setPagoError(null);
    try {
      const res = await fetch("/api/admin/cuentas-proveedor/registrar-pago", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(pagoForm),
      });
      if (!res.ok) throw new Error(`Error ${res.status}`);
      await res.json();
      setShowPagoModal(false);
      setPagoForm({ id_proveedor: 0, importe: 0, tipo: "PAGO", concepto: "" });
      cargarSaldos(); // Recargar tabla
    } catch (err) {
      setPagoError(err instanceof Error ? err.message : "Error al registrar pago");
    } finally {
      setPagoLoading(false);
    }
  };

  const abrirMovimientos = async (proveedor: Proveedor) => {
    setSelectedProveedor(proveedor);
    setShowMovimientosModal(true);
    await cargarMovimientos(proveedor.id_proveedor);
  };

  const abrirRegistroPago = (proveedor: Proveedor) => {
    setPagoForm({ ...pagoForm, id_proveedor: proveedor.id_proveedor });
    setShowPagoModal(true);
  };

  useEffect(() => {
    cargarSaldos();
  }, []);

  return (
    <div className="p-6 bg-white min-h-screen">
      <h1 className="text-3xl font-bold mb-2 text-gray-900">Gestión de Cuentas Corrientes</h1>
      <p className="text-gray-600 mb-6">Saldos de proveedores y registro de pagos</p>

      <button
        onClick={cargarSaldos}
        disabled={loading}
        className="px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 font-medium mb-6"
      >
        {loading ? "⏳ Cargando..." : "🔄 Actualizar saldos"}
      </button>

      {error && (
        <div className="mb-4 p-4 bg-red-50 border border-red-200 rounded-lg text-red-700">
          ❌ {error}
        </div>
      )}

      {proveedores.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse">
            <thead className="bg-gray-100 border-b-2 border-gray-300">
              <tr>
                <th className="px-4 py-3 text-left text-gray-700 font-semibold">ID</th>
                <th className="px-4 py-3 text-left text-gray-700 font-semibold">Proveedor</th>
                <th className="px-4 py-3 text-right text-gray-700 font-semibold">Saldo Deuda</th>
                <th className="px-4 py-3 text-left text-gray-700 font-semibold">Última Transacción</th>
                <th className="px-4 py-3 text-center text-gray-700 font-semibold">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {proveedores.map((prov) => (
                <tr key={prov.id_proveedor} className="border-b border-gray-200 hover:bg-gray-50">
                  <td className="px-4 py-3 text-gray-900">{prov.id_proveedor}</td>
                  <td className="px-4 py-3 text-gray-900 font-medium">{prov.nombre_proveedor}</td>
                  <td className="px-4 py-3 text-right text-gray-900 font-semibold">
                    ${(prov.saldo_deuda || 0).toFixed(2)}
                  </td>
                  <td className="px-4 py-3 text-gray-700">
                    {prov.fecha_ultima_transaccion
                      ? new Date(prov.fecha_ultima_transaccion).toLocaleDateString("es-AR")
                      : "-"}
                  </td>
                  <td className="px-4 py-3 text-center">
                    <button
                      onClick={() => abrirMovimientos(prov)}
                      className="px-3 py-1 bg-gray-200 text-gray-700 rounded hover:bg-gray-300 text-xs mr-2"
                    >
                      📋 Movimientos
                    </button>
                    <button
                      onClick={() => abrirRegistroPago(prov)}
                      className="px-3 py-1 bg-green-200 text-green-700 rounded hover:bg-green-300 text-xs"
                    >
                      💰 Pago
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {!loading && proveedores.length === 0 && !error && (
        <div className="text-center py-12 text-gray-500">Hacé clic en "Actualizar saldos"</div>
      )}

      {/* Modal Movimientos */}
      {showMovimientosModal && selectedProveedor && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-lg p-6 max-w-4xl w-full max-h-96 overflow-y-auto">
            <h2 className="text-2xl font-bold mb-4">
              Movimientos - {selectedProveedor.nombre_proveedor}
            </h2>
            {movimientosLoading ? (
              <p>⏳ Cargando...</p>
            ) : movimientos.length > 0 ? (
              <table className="w-full text-sm border-collapse">
                <thead className="bg-gray-100">
                  <tr>
                    <th className="px-3 py-2 text-left text-gray-700 font-semibold">Fecha</th>
                    <th className="px-3 py-2 text-left text-gray-700 font-semibold">Tipo</th>
                    <th className="px-3 py-2 text-right text-gray-700 font-semibold">Débito</th>
                    <th className="px-3 py-2 text-right text-gray-700 font-semibold">Crédito</th>
                    <th className="px-3 py-2 text-left text-gray-700 font-semibold">Concepto</th>
                    <th className="px-3 py-2 text-left text-gray-700 font-semibold">Usuario</th>
                  </tr>
                </thead>
                <tbody>
                  {movimientos.map((mov) => (
                    <tr key={mov.id_movimiento} className="border-b border-gray-200">
                      <td className="px-3 py-2 text-gray-700">
                        {new Date(mov.fecha_operacion).toLocaleDateString("es-AR")}
                      </td>
                      <td className="px-3 py-2 text-gray-700">{mov.tipo}</td>
                      <td className="px-3 py-2 text-right font-medium">
                        {mov.es_credito ? "-" : `$${(mov.importe || 0).toFixed(2)}`}
                      </td>
                      <td className="px-3 py-2 text-right font-medium">
                        {mov.es_credito ? `$${(mov.importe || 0).toFixed(2)}` : "-"}
                      </td>
                      <td className="px-3 py-2 text-gray-700">{mov.concepto}</td>
                      <td className="px-3 py-2 text-gray-700">{mov.usuario_responsable}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="text-gray-500">Sin movimientos registrados</p>
            )}
            <button
              onClick={() => setShowMovimientosModal(false)}
              className="mt-4 px-4 py-2 bg-gray-300 text-gray-700 rounded hover:bg-gray-400"
            >
              Cerrar
            </button>
          </div>
        </div>
      )}

      {/* Modal Registrar Pago */}
      {showPagoModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-lg p-6 w-full max-w-md">
            <h2 className="text-2xl font-bold mb-4">Registrar Pago</h2>
            {pagoError && (
              <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded text-red-700 text-sm">
                {pagoError}
              </div>
            )}
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Importe</label>
                <input
                  type="number"
                  value={pagoForm.importe || ""}
                  onChange={(e) =>
                    setPagoForm({ ...pagoForm, importe: parseFloat(e.target.value) || 0 })
                  }
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  placeholder="0.00"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Tipo</label>
                <select
                  value={pagoForm.tipo}
                  onChange={(e) => setPagoForm({ ...pagoForm, tipo: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option>PAGO</option>
                  <option>AJUSTE</option>
                  <option>DESCUENTO</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Concepto</label>
                <input
                  type="text"
                  value={pagoForm.concepto}
                  onChange={(e) => setPagoForm({ ...pagoForm, concepto: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  placeholder="Ej: Pago transferencia"
                />
              </div>
            </div>
            <div className="flex gap-3 mt-6">
              <button
                onClick={() => setShowPagoModal(false)}
                className="flex-1 px-4 py-2 bg-gray-300 text-gray-700 rounded hover:bg-gray-400"
              >
                Cancelar
              </button>
              <button
                onClick={registrarPago}
                disabled={pagoLoading}
                className="flex-1 px-4 py-2 bg-green-600 text-white rounded hover:bg-green-700 disabled:opacity-50"
              >
                {pagoLoading ? "⏳ Registrando..." : "✅ Registrar"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
