"use client";

import { useState, useEffect } from "react";

interface Proveedor {
  id_proveedor: number;
  razon_social: string;
  cuit: string;
  condicion_iva: string;
  telefono: string;
  email: string;
  direccion: string;
  estado: string;
  fecha_creacion: string;
}

interface ProveedoresResponse {
  total: number;
  proveedores: Proveedor[];
}

export default function ProveedoresPage() {
  const [proveedores, setProveedores] = useState<Proveedor[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  
  const [filtros, setFiltros] = useState({
    nombre: "",
    estado: "todos",
  });

  const cargarProveedores = async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (filtros.nombre) params.append("nombre", filtros.nombre);
      if (filtros.estado !== "todos") params.append("estado", filtros.estado);
      params.append("limit", "100");
      
      const res = await fetch(`/api/admin/proveedores?${params.toString()}`);
      if (!res.ok) throw new Error(`Error ${res.status}`);
      const data: ProveedoresResponse = await res.json();
      setProveedores(data.proveedores);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error desconocido");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    cargarProveedores();
  }, []);

  return (
    <div className="p-6 bg-white min-h-screen">
      <h1 className="text-3xl font-bold mb-2 text-gray-900">Gestión de Proveedores</h1>
      <p className="text-gray-600 mb-6">Listado de proveedores activos e inactivos</p>

      <div className="mb-6 p-4 bg-gray-50 rounded-lg border border-gray-200 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Filtrar por nombre</label>
            <input
              type="text"
              value={filtros.nombre}
              onChange={(e) => setFiltros({ ...filtros, nombre: e.target.value })}
              placeholder="Razón social..."
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Estado</label>
            <select
              value={filtros.estado}
              onChange={(e) => setFiltros({ ...filtros, estado: e.target.value })}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="todos">Todos</option>
              <option value="activo">Activo</option>
              <option value="inactivo">Inactivo</option>
            </select>
          </div>
        </div>
        <button
          onClick={cargarProveedores}
          disabled={loading}
          className="px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 font-medium"
        >
          {loading ? "⏳ Filtrando..." : "🔍 Filtrar"}
        </button>
      </div>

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
                <th className="px-4 py-3 text-left text-gray-700 font-semibold">Razón Social</th>
                <th className="px-4 py-3 text-left text-gray-700 font-semibold">CUIT</th>
                <th className="px-4 py-3 text-left text-gray-700 font-semibold">Email</th>
                <th className="px-4 py-3 text-left text-gray-700 font-semibold">Teléfono</th>
                <th className="px-4 py-3 text-left text-gray-700 font-semibold">Condición IVA</th>
                <th className="px-4 py-3 text-center text-gray-700 font-semibold">Estado</th>
                <th className="px-4 py-3 text-left text-gray-700 font-semibold">Fecha Alta</th>
              </tr>
            </thead>
            <tbody>
              {proveedores.map((proveedor) => (
                <tr
                  key={proveedor.id_proveedor}
                  className={`border-b border-gray-200 ${
                    proveedor.estado === "activo" ? "hover:bg-gray-50" : "bg-gray-100"
                  }`}
                >
                  <td className="px-4 py-3 text-gray-900 font-mono">{proveedor.id_proveedor}</td>
                  <td className="px-4 py-3 text-gray-900 font-medium">{proveedor.razon_social}</td>
                  <td className="px-4 py-3 text-gray-700">{proveedor.cuit}</td>
                  <td className="px-4 py-3 text-gray-700">{proveedor.email || "-"}</td>
                  <td className="px-4 py-3 text-gray-700">{proveedor.telefono || "-"}</td>
                  <td className="px-4 py-3 text-gray-700 text-xs">{proveedor.condicion_iva}</td>
                  <td className="px-4 py-3 text-center">
                    <span
                      className={`inline-block px-3 py-1 rounded-full text-xs font-semibold ${
                        proveedor.estado === "activo"
                          ? "bg-green-100 text-green-700"
                          : "bg-red-100 text-red-700"
                      }`}
                    >
                      {proveedor.estado === "activo" ? "✅ Activo" : "❌ Inactivo"}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-gray-700">
                    {new Date(proveedor.fecha_creacion).toLocaleDateString("es-AR")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {!loading && proveedores.length === 0 && !error && (
        <div className="text-center py-12 text-gray-500">
          Sin resultados. Intenta ajustar los filtros.
        </div>
      )}

      {proveedores.length > 0 && (
        <div className="mt-4 p-4 bg-blue-50 border border-blue-200 rounded-lg text-blue-700 text-sm">
          📊 Total: {proveedores.length} proveedores
        </div>
      )}
    </div>
  );
}
