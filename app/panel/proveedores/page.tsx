"use client";

import { useState, useEffect } from "react";

interface Proveedor {
  id_proveedor: number;
  razon_social: string;
  cuit: string | null;
  telefono: string | null;
  email: string | null;
  estado: string;
}

interface FilaCuenta {
  fecha: string;
  tipo: "FACTURA" | "NOTA_CREDITO" | "PAGO";
  concepto: string;
  debe: number;
  haber: number;
  saldo: number;
}

interface CuentaResponse {
  saldo_final: number;
  total: number;
  filas: FilaCuenta[];
}

const esActivo = (estado: string | null | undefined) => (estado ?? "").toLowerCase() === "activo";

const moneda = (n: number) =>
  new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS" }).format(n);

// "2026-10-15" -> "15/10/2026" (sin pasar por Date para evitar corrimientos de zona horaria)
const fechaCorta = (f: string) => {
  const [y, m, d] = (f || "").slice(0, 10).split("-");
  return y && m && d ? `${d}/${m}/${y}` : "-";
};

const inputCls =
  "w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500";

export default function ProveedoresPage() {
  const [proveedores, setProveedores] = useState<Proveedor[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filtros, setFiltros] = useState({ nombre: "", estado: "todos" });

  // Nuevo proveedor
  const [showCrear, setShowCrear] = useState(false);
  const [crearForm, setCrearForm] = useState({ razon_social: "", cuit: "", email: "", telefono: "" });
  const [crearLoading, setCrearLoading] = useState(false);
  const [crearError, setCrearError] = useState<string | null>(null);

  // Editar
  const [showEditar, setShowEditar] = useState(false);
  const [editarOriginal, setEditarOriginal] = useState<Proveedor | null>(null);
  const [editarForm, setEditarForm] = useState({
    razon_social: "",
    cuit: "",
    telefono: "",
    email: "",
    activo: true,
  });
  const [editarLoading, setEditarLoading] = useState(false);
  const [editarError, setEditarError] = useState<string | null>(null);

  // Cuenta
  const [cuentaProv, setCuentaProv] = useState<Proveedor | null>(null);
  const [cuenta, setCuenta] = useState<CuentaResponse | null>(null);
  const [cuentaLoading, setCuentaLoading] = useState(false);
  const [cuentaError, setCuentaError] = useState<string | null>(null);

  const cargarProveedores = async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (filtros.nombre) params.append("nombre", filtros.nombre);
      if (filtros.estado !== "todos") params.append("estado", filtros.estado);
      params.append("limit", "200");
      const res = await fetch(`/api/admin/proveedores?${params.toString()}`);
      if (!res.ok) throw new Error(`Error ${res.status}`);
      const data = await res.json();
      setProveedores(data.proveedores);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error desconocido");
    } finally {
      setLoading(false);
    }
  };

  const crearProveedor = async () => {
    if (!crearForm.razon_social || !crearForm.cuit) {
      setCrearError("Nombre y CUIT requeridos");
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
      setCrearForm({ razon_social: "", cuit: "", email: "", telefono: "" });
      cargarProveedores();
    } catch (err) {
      setCrearError(err instanceof Error ? err.message : "Error al crear");
    } finally {
      setCrearLoading(false);
    }
  };

  const abrirEditar = (p: Proveedor) => {
    setEditarOriginal(p);
    setEditarForm({
      razon_social: p.razon_social,
      cuit: p.cuit || "",
      telefono: p.telefono || "",
      email: p.email || "",
      activo: esActivo(p.estado),
    });
    setEditarError(null);
    setShowEditar(true);
  };

  const guardarEdicion = async () => {
    if (!editarOriginal) return;
    if (!editarForm.razon_social.trim() || !editarForm.cuit.trim()) {
      setEditarError("Nombre y CUIT requeridos");
      return;
    }
    setEditarLoading(true);
    setEditarError(null);
    try {
      const body: Record<string, string> = {
        razon_social: editarForm.razon_social,
        cuit: editarForm.cuit,
        telefono: editarForm.telefono,
        email: editarForm.email,
      };
      // Solo se envía el estado si cambió, para no tocar el formato guardado
      if (editarForm.activo !== esActivo(editarOriginal.estado)) {
        body.estado = editarForm.activo ? "activo" : "inactivo";
      }
      const res = await fetch(`/api/admin/proveedores/${editarOriginal.id_proveedor}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || `Error ${res.status}`);
      }
      setShowEditar(false);
      cargarProveedores();
    } catch (err) {
      setEditarError(err instanceof Error ? err.message : "Error al guardar");
    } finally {
      setEditarLoading(false);
    }
  };

  const abrirCuenta = async (p: Proveedor) => {
    setCuentaProv(p);
    setCuenta(null);
    setCuentaError(null);
    setCuentaLoading(true);
    try {
      const res = await fetch(`/api/admin/proveedores/${p.id_proveedor}/cuenta`);
      if (!res.ok) throw new Error(`Error ${res.status}`);
      setCuenta(await res.json());
    } catch (err) {
      setCuentaError(err instanceof Error ? err.message : "Error al cargar la cuenta");
    } finally {
      setCuentaLoading(false);
    }
  };

  useEffect(() => {
    cargarProveedores();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="p-6 bg-white min-h-screen">
      <h1 className="text-3xl font-bold mb-2 text-gray-900">Gestión de Proveedores</h1>
      <p className="text-gray-600 mb-6">Cuenta corriente y datos de cada proveedor</p>

      <div className="mb-6 p-4 bg-gray-50 rounded-lg border border-gray-200 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Filtrar por nombre</label>
            <input
              type="text"
              value={filtros.nombre}
              onChange={(e) => setFiltros({ ...filtros, nombre: e.target.value })}
              onKeyDown={(e) => e.key === "Enter" && cargarProveedores()}
              placeholder="Razón social..."
              className={inputCls}
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Estado</label>
            <select
              value={filtros.estado}
              onChange={(e) => setFiltros({ ...filtros, estado: e.target.value })}
              className={inputCls}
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
            onClick={() => {
              setCrearError(null);
              setShowCrear(true);
            }}
            className="px-6 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 font-medium"
          >
            ➕ Nuevo Proveedor
          </button>
        </div>
      </div>

      {error && (
        <div className="mb-4 p-4 bg-red-50 border border-red-200 rounded-lg text-red-700">❌ {error}</div>
      )}

      {proveedores.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse">
            <thead className="bg-gray-100 border-b-2 border-gray-300">
              <tr>
                <th className="px-4 py-3 text-left text-gray-700 font-semibold">Proveedor</th>
                <th className="px-4 py-3 text-right text-gray-700 font-semibold w-48"> </th>
              </tr>
            </thead>
            <tbody>
              {proveedores.map((p) => (
                <tr key={p.id_proveedor} className="border-b border-gray-200 hover:bg-gray-50">
                  <td
                    className={`px-4 py-3 font-medium ${
                      esActivo(p.estado) ? "text-gray-900" : "text-gray-400 italic"
                    }`}
                  >
                    {p.razon_social}
                  </td>
                  <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                    <button
                      onClick={() => abrirCuenta(p)}
                      className="px-3 py-1 bg-gray-200 text-gray-800 rounded hover:bg-gray-300 text-xs font-medium"
                    >
                      📋 Cuenta
                    </button>
                    <button
                      onClick={() => abrirEditar(p)}
                      className="px-3 py-1 bg-blue-200 text-blue-800 rounded hover:bg-blue-300 text-xs font-medium"
                    >
                      ✏️ Editar
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {!loading && proveedores.length === 0 && !error && (
        <div className="text-center py-12 text-gray-500">Sin resultados. Probá ajustar los filtros.</div>
      )}

      {/* Nuevo proveedor */}
      {showCrear && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-lg p-6 w-full max-w-md">
            <h2 className="text-2xl font-bold mb-4 text-gray-900">Nuevo Proveedor</h2>
            {crearError && (
              <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded text-red-700 text-sm">
                {crearError}
              </div>
            )}
            <div className="space-y-4">
              {(
                [
                  ["razon_social", "Nombre", "text"],
                  ["cuit", "CUIT", "text"],
                  ["telefono", "Teléfono", "text"],
                  ["email", "Email", "email"],
                ] as const
              ).map(([campo, label, tipo]) => (
                <div key={campo}>
                  <label className="block text-sm font-medium text-gray-700 mb-1">{label}</label>
                  <input
                    type={tipo}
                    value={crearForm[campo]}
                    onChange={(e) => setCrearForm({ ...crearForm, [campo]: e.target.value })}
                    className={inputCls}
                  />
                </div>
              ))}
            </div>
            <div className="flex gap-3 mt-6">
              <button
                onClick={() => setShowCrear(false)}
                className="flex-1 px-4 py-2 bg-gray-300 text-gray-800 rounded hover:bg-gray-400"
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

      {/* Editar */}
      {showEditar && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-lg p-6 w-full max-w-md">
            <h2 className="text-2xl font-bold mb-4 text-gray-900">Editar Proveedor</h2>
            {editarError && (
              <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded text-red-700 text-sm">
                {editarError}
              </div>
            )}
            <div className="space-y-4">
              <label className="flex items-center justify-between p-3 rounded-lg border border-gray-200 bg-gray-50 cursor-pointer">
                <span className="text-sm font-medium text-gray-800">
                  {editarForm.activo ? "🟢 Proveedor activo" : "🔴 Proveedor inactivo"}
                </span>
                <input
                  type="checkbox"
                  checked={editarForm.activo}
                  onChange={(e) => setEditarForm({ ...editarForm, activo: e.target.checked })}
                  className="size-5"
                />
              </label>
              {(
                [
                  ["razon_social", "Nombre", "text"],
                  ["cuit", "CUIT", "text"],
                  ["telefono", "Teléfono", "text"],
                  ["email", "Email", "email"],
                ] as const
              ).map(([campo, label, tipo]) => (
                <div key={campo}>
                  <label className="block text-sm font-medium text-gray-700 mb-1">{label}</label>
                  <input
                    type={tipo}
                    value={editarForm[campo]}
                    onChange={(e) => setEditarForm({ ...editarForm, [campo]: e.target.value })}
                    className={inputCls}
                  />
                </div>
              ))}
            </div>
            <div className="flex gap-3 mt-6">
              <button
                onClick={() => setShowEditar(false)}
                className="flex-1 px-4 py-2 bg-gray-300 text-gray-800 rounded hover:bg-gray-400"
              >
                Cancelar
              </button>
              <button
                onClick={guardarEdicion}
                disabled={editarLoading}
                className="flex-1 px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 disabled:opacity-50"
              >
                {editarLoading ? "⏳ Guardando..." : "💾 Guardar"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Cuenta */}
      {cuentaProv && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-lg p-6 w-full max-w-5xl max-h-[88vh] flex flex-col">
            <div className="flex items-start justify-between gap-4 mb-4">
              <div>
                <h2 className="text-2xl font-bold text-gray-900">Cuenta · {cuentaProv.razon_social}</h2>
                {cuenta && (
                  <p className="text-sm text-gray-600 mt-1">
                    {cuenta.total} comprobantes · Saldo actual:{" "}
                    <span className={`font-bold ${cuenta.saldo_final > 0 ? "text-red-600" : "text-green-700"}`}>
                      {moneda(cuenta.saldo_final)}
                    </span>
                  </p>
                )}
              </div>
              <button
                onClick={() => setCuentaProv(null)}
                className="px-4 py-2 bg-gray-300 text-gray-800 rounded hover:bg-gray-400 shrink-0"
              >
                Cerrar
              </button>
            </div>

            <div className="overflow-y-auto">
              {cuentaLoading && <p className="text-gray-600">⏳ Cargando...</p>}
              {cuentaError && (
                <div className="p-3 bg-red-50 border border-red-200 rounded text-red-700 text-sm">
                  ❌ {cuentaError}
                </div>
              )}
              {cuenta && cuenta.filas.length === 0 && (
                <p className="text-gray-500">Este proveedor no tiene comprobantes.</p>
              )}
              {cuenta && cuenta.filas.length > 0 && (
                <table className="w-full text-sm border-collapse">
                  <thead className="bg-gray-100 sticky top-0">
                    <tr>
                      <th className="px-3 py-2 text-left text-gray-700 font-semibold">Fecha</th>
                      <th className="px-3 py-2 text-left text-gray-700 font-semibold">Comprobante</th>
                      <th className="px-3 py-2 text-right text-gray-700 font-semibold">Debe</th>
                      <th className="px-3 py-2 text-right text-gray-700 font-semibold">Haber</th>
                      <th className="px-3 py-2 text-right text-gray-700 font-semibold">Saldo</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...cuenta.filas].reverse().map((f, i) => (
                      <tr key={i} className="border-b border-gray-200">
                        <td className="px-3 py-2 text-gray-700 whitespace-nowrap">{fechaCorta(f.fecha)}</td>
                        <td className="px-3 py-2 text-gray-900">{f.concepto}</td>
                        <td className="px-3 py-2 text-right text-gray-900">
                          {f.debe > 0 ? moneda(f.debe) : ""}
                        </td>
                        <td className="px-3 py-2 text-right text-green-700">
                          {f.haber > 0 ? `-${moneda(f.haber)}` : ""}
                        </td>
                        <td
                          className={`px-3 py-2 text-right font-semibold ${
                            f.saldo > 0 ? "text-red-600" : "text-green-700"
                          }`}
                        >
                          {moneda(f.saldo)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
