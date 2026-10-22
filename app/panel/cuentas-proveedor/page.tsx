"use client";

import { useState, useEffect } from "react";

export default function CuentasProveedorPage() {
  const [proveedores, setProveedores] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  const cargarSaldos = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/cuentas-proveedor/saldos");
      const data = await res.json();
      setProveedores(data.saldos || []);
    } catch (err) {
      console.error("Error:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    cargarSaldos();
  }, []);

  return (
    <div className="p-6">
      <h1 className="text-3xl font-bold mb-4">Cuentas Corrientes</h1>
      <button onClick={cargarSaldos} disabled={loading} className="px-4 py-2 bg-blue-600 text-white rounded mb-4">
        {loading ? "Cargando..." : "Actualizar"}
      </button>
      <table className="w-full border-collapse border border-gray-300">
        <thead>
          <tr className="bg-gray-200">
            <th className="border p-2">Proveedor</th>
            <th className="border p-2">Saldo</th>
          </tr>
        </thead>
        <tbody>
          {proveedores.map((p) => (
            <tr key={p.id_proveedor} className="border">
              <td className="border p-2">{p.nombre_proveedor}</td>
              <td className="border p-2">${(p.saldo_deuda || 0).toFixed(2)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
