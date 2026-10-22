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

  // Modal crear
  const [showCrear, setShowCrear] = useState(false);
  const [crearForm, setCrearForm] = useState({
    razon_social: "",
    cuit: "",
    email: "",
    telefono: "",
    direccion: "",
    condicion_iva: "IVA Responsable",
  });
  const [crearLoading, setCrearLoading] = useState(false);
  const [crearError, setCrearError] = useState<string | null>(null);

  // Modal editar
  const [showEditar, setShowEditar] = useState(false);
  const [editarForm, setEditarForm] = useState({
    id: 0,
    razon_social: "",
    email: "",
    telefono: "",
    direccion: "",
    condicion_iva: "IVA Responsable",
  });
  const [editarLoading, setEditarLoading] = useState(false);
  const [editarError, setEditarError] = useState<string | null>(null);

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

  const crearProveedor = async () => {
    if (!crearForm.razon_social || !crearForm.cuit) {
      setCrearError("Razón social y CUIT requeridos");
      return;
    }

    setCrearLoading(true);
    setCrearError(null);
    try {
      const res = await fetch("/api/admin/proveedores/crear", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(crearForm),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || `Error ${res.status}`);
      }
      setShowCrear(false);
      setCrearForm({
        razon_social: "",
        cuit: "",
        email: "",
        telefono: "",
        direccion: "",
        condicion_iva: "IVA Responsable",
      });
      cargarProveedores();
    } catch (err) {
      setCrearError(err instanceof Error ? err.message : "Error al crear");
    } finally {
      setCrearLoading(false);
    }
  };

  const abrirEditar = (proveedor: Proveedor) => {
    setEditarForm({
      id: proveedor.id_proveedor,
      razon_social: proveedor.razon_social,
      email: proveedor.email || "",
      telefono: proveedor.telefono || "",
      direccion: proveedor.direccion || "",
      condicion_iva: proveedor.condicion_iva,
    });
    setShowEditar(true);
  };

  const editarProveedor = async () => {
    if (!editarForm.razon_social) {
      setEditarError("Razón social requerida");
      return;
    }

    setEditarLoading(true);
    setEditarError(null);
    try {
      const res = await fetch(`/api/admin/proveedores/${editarForm.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          razon_social: editarForm.razon_social,
          email: editarForm.email || null,
          telefono: editarForm.telefono || null,
          direccion: editarForm.direccion || null,
          condicion_iva: editarForm.condicion_iva,
        }),
      });
      if (!res.ok) throw new Error(`Error ${res.status}`);
      setShowEditar(false);
      cargarProveedores();
    } catch (err) {
      setEditarError(err instanceof Error ? err.message : "Error al editar");
    } finally {
      setEditarLoading(false);
    }
  };

  const cambiarEstado = async (id: number, nuevoEstado: string) => {
    try {
      const res = await fetch(`/api/admin/proveedores/${id}/estado`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ estado: nuevoEstado }),
      });
      if (!res.ok) throw new Error(`Error ${res.status}`);
      cargarProveedores();
    } catch (err) {
      console.error("Error al cambiar estado:", err);
    }
  };

  useEffect(() => {
    cargarProveedores();
  }, []);

  return (
    <div className="p-6 bg-white min-h-screen">
      <h1 className="text-3xl font-bold mb-2 text-gray-900">Gestión de Proveedores</h1>
      <p className="text-gray-600 mb-6">Listado y gestión de proveedores</p>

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
        <div className="flex gap-3">
          <button
            onClick={cargarProveedores}
            disabled={loading}
            className="px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 font-medium"
          >
            {loading ? "⏳ Filtrando..." : "🔍 Filtrar"}
          </button>
          <button
            onClick={() => setShowCrear(true)}
            className="px-6 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 font-medium"
          >
            ➕ Nuevo Proveedor
          </button>
        </div>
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
                <th className="px-4 py-3 text-center text-gray-700 font-semibold">Estado</th>
                <th className="px-4 py-3 text-center text-gray-700 font-semibold">Acciones</th>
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
                  <td className="px-4 py-3 text-center space-x-2">
                    <button
                      onClick={() => abrirEditar(proveedor)}
                      className="px-3 py-1 bg-blue-200 text-blue-700 rounded hover:bg-blue-300 text-xs"
                    >
                      ✏️ Editar
                    </button>
                    <button
                      onClick={() =>
                        cambiarEstado(
                          proveedor.id_proveedor,
                          proveedor.estado === "activo" ? "inactivo" : "activo"
                        )
                      }
                      className={`px-3 py-1 rounded text-xs font-medium ${
                        proveedor.estado === "activo"
                          ? "bg-red-200 text-red-700 hover:bg-red-300"
                          : "bg-green-200 text-green-700 hover:bg-green-300"
                      }`}
                    >
                      {proveedor.estado === "activo" ? "🔴 Desactivar" : "🟢 Activar"}
                    </button>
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

      {/* Modal Crear */}
      {showCrear && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-lg p-6 w-full max-w-md">
            <h2 className="text-2xl font-bold mb-4">Crear Proveedor</h2>
            {crearError && (
              <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded text-red-700 text-sm">
                {crearError}
              </div>
            )}
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Razón Social</label>
                <input
                  type="text"
                  value={crearForm.razon_social}
                  onChange={(e) =>
                    setCrearForm({ ...crearForm, razon_social: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  placeholder="Ej: Prov S.A."
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">CUIT</label>
                <input
                  type="text"
                  value={crearForm.cuit}
                  onChange={(e) => setCrearForm({ ...crearForm, cuit: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  placeholder="Ej: 20-12345678-9"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Email</label>
                <input
                  type="email"
                  value={crearForm.email}
                  onChange={(e) => setCrearForm({ ...crearForm, email: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  placeholder="correo@proveedor.com"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Teléfono</label>
                <input
                  type="text"
                  value={crearForm.telefono}
                  onChange={(e) => setCrearForm({ ...crearForm, telefono: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  placeholder="+54 341 5040620"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Dirección</label>
                <input
                  type="text"
                  value={crearForm.direccion}
                  onChange={(e) => setCrearForm({ ...crearForm, direccion: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  placeholder="Calle y número"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Condición IVA</label>
                <select
                  value={crearForm.condicion_iva}
                  onChange={(e) =>
                    setCrearForm({ ...crearForm, condicion_iva: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="IVA Responsable">IVA Responsable</option>
                  <option value="Monotributista">Monotributista</option>
                  <option value="Consumidor Final">Consumidor Final</option>
                  <option value="Exento">Exento</option>
                </select>
              </div>
            </div>
            <div className="flex gap-3 mt-6">
              <button
                onClick={() => setShowCrear(false)}
                className="flex-1 px-4 py-2 bg-gray-300 text-gray-700 rounded hover:bg-gray-400"
              >
                Cancelar
              </button>
              <button
                onClick={crearProveedor}
                disabled={crearLoading}
                className="flex-1 px-4 py-2 bg-green-600 text-white rounded hover:bg-green-700 disabled:opacity-50"
              >
                {crearLoading ? "⏳ Creando..." : "✅ Crear"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Editar */}
      {showEditar && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-lg p-6 w-full max-w-md">
            <h2 className="text-2xl font-bold mb-4">Editar Proveedor</h2>
            {editarError && (
              <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded text-red-700 text-sm">
                {editarError}
              </div>
            )}
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Razón Social</label>
                <input
                  type="text"
                  value={editarForm.razon_social}
                  onChange={(e) =>
                    setEditarForm({ ...editarForm, razon_social: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Email</label>
                <input
                  type="email"
                  value={editarForm.email}
                  onChange={(e) => setEditarForm({ ...editarForm, email: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Teléfono</label>
                <input
                  type="text"
                  value={editarForm.telefono}
                  onChange={(e) => setEditarForm({ ...editarForm, telefono: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Dirección</label>
                <input
                  type="text"
                  value={editarForm.direccion}
                  onChange={(e) => setEditarForm({ ...editarForm, direccion: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Condición IVA</label>
                <select
                  value={editarForm.condicion_iva}
                  onChange={(e) =>
                    setEditarForm({ ...editarForm, condicion_iva: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="IVA Responsable">IVA Responsable</option>
                  <option value="Monotributista">Monotributista</option>
                  <option value="Consumidor Final">Consumidor Final</option>
                  <option value="Exento">Exento</option>
                </select>
              </div>
            </div>
            <div className="flex gap-3 mt-6">
              <button
                onClick={() => setShowEditar(false)}
                className="flex-1 px-4 py-2 bg-gray-300 text-gray-700 rounded hover:bg-gray-400"
              >
                Cancelar
              </button>
              <button
                onClick={editarProveedor}
                disabled={editarLoading}
                className="flex-1 px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 disabled:opacity-50"
              >
                {editarLoading ? "⏳ Guardando..." : "💾 Guardar"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
