"use client";

import { useState, useEffect } from "react";

interface Producto {
  id_producto: number;
  codigo_interno: string;
  nombre: string;
  precio_publico: number;
  margen_publico: number;
  fecha_actualizacion: string;
}

interface CambioPrecio {
  id_historial: number;
  fecha_cambio: string;
  precio_anterior: number;
  precio_nuevo: number;
  tipo_cambio: string;
  usuario_responsable: string;
}

interface PreciosResponse {
  total: number;
  productos: Producto[];
}

interface HistorialResponse {
  total: number;
  historial: CambioPrecio[];
}

export default function GestorPreciosPage() {
  const [productos, setProductos] = useState<Producto[]>([]);
  // Arranca en true: la carga inicial del montaje está pendiente desde el primer render.
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Modal historial
  const [showHistorialModal, setShowHistorialModal] = useState(false);
  const [selectedProducto, setSelectedProducto] = useState<Producto | null>(null);
  const [historial, setHistorial] = useState<CambioPrecio[]>([]);
  const [historialLoading, setHistorialLoading] = useState(false);

  // Modal aumento
  const [showAumentoModal, setShowAumentoModal] = useState(false);
  const [aumentoForm, setAumentoForm] = useState({
    id_producto: 0,
    porcentaje_aumento: 0,
    motivo: "",
  });
  const [aumentoLoading, setAumentoLoading] = useState(false);
  const [aumentoError, setAumentoError] = useState<string | null>(null);

  const cargarProductos = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/precios/listado");
      if (!res.ok) {
        // Si no existe endpoint listado, cargar desde historial con limit alto
        setProductos([]);
        return;
      }
      const data: PreciosResponse = await res.json();
      setProductos(data.productos);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error desconocido");
    } finally {
      setLoading(false);
    }
  };

  const cargarHistorial = async (idProducto: number) => {
    setHistorialLoading(true);
    try {
      const res = await fetch(
        `/api/admin/precios/historial?id_producto=${idProducto}&limit=20`
      );
      if (!res.ok) throw new Error(`Error ${res.status}`);
      const data: HistorialResponse = await res.json();
      setHistorial(data.historial);
    } catch (err) {
      console.error("Error cargando historial:", err);
    } finally {
      setHistorialLoading(false);
    }
  };

  const aplicarAumento = async () => {
    if (!aumentoForm.porcentaje_aumento) {
      setAumentoError("Ingresa un porcentaje");
      return;
    }
    // Confirmación previa: el aumento REEMPLAZA precios de venta vigentes (solo a futuro; el historial anterior no se toca).
    setAumentoLoading(true);
    setAumentoError(null);
    try {
      // 1) Vista previa: el servidor no escribe sin `confirmado: true` y devuelve el resumen de impacto.
      const previa = await fetch("/api/admin/precios/aplicar-aumento", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(aumentoForm),
      });
      if (!previa.ok) throw new Error(`Error ${previa.status}`);
      const resumen = await previa.json();
      if (resumen.requiere_confirmacion) {
        const money = (n: number) => new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS" }).format(Number(n) || 0);
        const ok = window.confirm(
          `Aumento de ${resumen.porcentaje_aumento}% sobre 1 producto:\nPrecio actual: ${money(resumen.precio_anterior)} → nuevo: ${money(resumen.precio_nuevo)}\n\nReemplaza el precio de venta vigente (solo a futuro; queda registro en el historial de precios).\n¿Es a propósito o fue sin querer? Aceptar = aplicar · Cancelar = no tocar nada.`);
        if (!ok) { setAumentoLoading(false); return; }
        // 2) Confirmación explícita.
        const res = await fetch("/api/admin/precios/aplicar-aumento", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...aumentoForm, confirmado: true }),
        });
        if (!res.ok) throw new Error(`Error ${res.status}`);
        await res.json();
      }
      setShowAumentoModal(false);
      setAumentoForm({ id_producto: 0, porcentaje_aumento: 0, motivo: "" });
      cargarProductos();
    } catch (err) {
      setAumentoError(err instanceof Error ? err.message : "Error al aplicar aumento");
    } finally {
      setAumentoLoading(false);
    }
  };

  const abrirHistorial = async (producto: Producto) => {
    setSelectedProducto(producto);
    setShowHistorialModal(true);
    await cargarHistorial(producto.id_producto);
  };

  const abrirAumento = (producto: Producto) => {
    setAumentoForm({ ...aumentoForm, id_producto: producto.id_producto });
    setShowAumentoModal(true);
  };

  // Carga inicial: la respuesta llega por promesa y se descarta si el componente se desmonta.
  useEffect(() => {
    let vigente = true;
    fetch("/api/admin/precios/listado")
      .then(async (res) => {
        if (!vigente) return;
        if (!res.ok) { setProductos([]); return; }
        const data: PreciosResponse = await res.json();
        if (vigente) setProductos(data.productos);
      })
      .catch((err) => { if (vigente) setError(err instanceof Error ? err.message : "Error desconocido"); })
      .finally(() => { if (vigente) setLoading(false); });
    return () => { vigente = false; };
  }, []);

  return (
    <div className="p-6 bg-white min-h-screen">
      <h1 className="text-3xl font-bold mb-2 text-gray-900">Gestión de Precios</h1>
      <p className="text-gray-600 mb-6">Aplicar aumentos y ver historial de cambios</p>

      <button
        onClick={cargarProductos}
        disabled={loading}
        className="px-6 py-2 bg-neutral-600 text-white rounded-lg hover:bg-neutral-700 disabled:opacity-50 font-medium mb-6"
      >
        {loading ? "⏳ Cargando..." : "🔄 Actualizar productos"}
      </button>

      {error && (
        <div className="mb-4 p-4 bg-neutral-50 border border-neutral-200 rounded-lg text-neutral-700">
          ❌ {error}
        </div>
      )}

      {productos.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse">
            <thead className="bg-gray-100 border-b-2 border-gray-300">
              <tr>
                <th className="px-4 py-3 text-left text-gray-700 font-semibold">Código</th>
                <th className="px-4 py-3 text-left text-gray-700 font-semibold">Producto</th>
                <th className="px-4 py-3 text-right text-gray-700 font-semibold">Precio Actual</th>
                <th className="px-4 py-3 text-right text-gray-700 font-semibold">Margen %</th>
                <th className="px-4 py-3 text-left text-gray-700 font-semibold">Última Actualización</th>
                <th className="px-4 py-3 text-center text-gray-700 font-semibold">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {productos.map((prod) => (
                <tr key={prod.id_producto} className="border-b border-gray-200 hover:bg-gray-50">
                  <td className="px-4 py-3 text-gray-900 font-mono">{prod.codigo_interno}</td>
                  <td className="px-4 py-3 text-gray-900">{prod.nombre}</td>
                  <td className="px-4 py-3 text-right text-gray-900 font-semibold">
                    ${(prod.precio_publico || 0).toFixed(2)}
                  </td>
                  <td className="px-4 py-3 text-right text-gray-700">
                    {(prod.margen_publico || 0).toFixed(1)}%
                  </td>
                  <td className="px-4 py-3 text-gray-700">
                    {prod.fecha_actualizacion
                      ? new Date(prod.fecha_actualizacion).toLocaleDateString("es-AR")
                      : "-"}
                  </td>
                  <td className="px-4 py-3 text-center">
                    <button
                      onClick={() => abrirHistorial(prod)}
                      className="px-3 py-1 bg-gray-200 text-gray-700 rounded hover:bg-gray-300 text-xs mr-2"
                    >
                      📊 Historial
                    </button>
                    <button
                      onClick={() => abrirAumento(prod)}
                      className="px-3 py-1 bg-neutral-200 text-neutral-700 rounded hover:bg-neutral-300 text-xs"
                    >
                      📈 Aumento
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {!loading && productos.length === 0 && !error && (
        <div className="text-center py-12 text-gray-500">Hacé clic en &quot;Actualizar productos&quot;</div>
      )}

      {/* Modal Historial */}
      {showHistorialModal && selectedProducto && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-lg p-6 max-w-4xl w-full max-h-96 overflow-y-auto">
            <h2 className="text-2xl font-bold mb-4">
              Historial de Precios - {selectedProducto.nombre}
            </h2>
            {historialLoading ? (
              <p>⏳ Cargando...</p>
            ) : historial.length > 0 ? (
              <table className="w-full text-sm border-collapse">
                <thead className="bg-gray-100">
                  <tr>
                    <th className="px-3 py-2 text-left text-gray-700 font-semibold">Fecha</th>
                    <th className="px-3 py-2 text-right text-gray-700 font-semibold">Precio Anterior</th>
                    <th className="px-3 py-2 text-right text-gray-700 font-semibold">Precio Nuevo</th>
                    <th className="px-3 py-2 text-center text-gray-700 font-semibold">% Cambio</th>
                    <th className="px-3 py-2 text-left text-gray-700 font-semibold">Tipo</th>
                    <th className="px-3 py-2 text-left text-gray-700 font-semibold">Usuario</th>
                  </tr>
                </thead>
                <tbody>
                  {historial.map((cambio) => {
                    const pctCambio =
                      cambio.precio_anterior > 0
                        ? (((cambio.precio_nuevo - cambio.precio_anterior) /
                            cambio.precio_anterior) *
                            100).toFixed(2)
                        : 0;
                    return (
                      <tr key={cambio.id_historial} className="border-b border-gray-200">
                        <td className="px-3 py-2 text-gray-700">
                          {new Date(cambio.fecha_cambio).toLocaleDateString("es-AR")}
                        </td>
                        <td className="px-3 py-2 text-right text-gray-900">
                          ${(cambio.precio_anterior || 0).toFixed(2)}
                        </td>
                        <td className="px-3 py-2 text-right text-gray-900 font-semibold">
                          ${(cambio.precio_nuevo || 0).toFixed(2)}
                        </td>
                        <td className="px-3 py-2 text-center text-gray-900 font-medium">
                          {Number(pctCambio) > 0 ? "+" : ""}{pctCambio}%
                        </td>
                        <td className="px-3 py-2 text-gray-700">{cambio.tipo_cambio}</td>
                        <td className="px-3 py-2 text-gray-700">{cambio.usuario_responsable}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : (
              <p className="text-gray-500">Sin historial de cambios</p>
            )}
            <button
              onClick={() => setShowHistorialModal(false)}
              className="mt-4 px-4 py-2 bg-gray-300 text-gray-700 rounded hover:bg-gray-400"
            >
              Cerrar
            </button>
          </div>
        </div>
      )}

      {/* Modal Aumento */}
      {showAumentoModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-lg p-6 w-full max-w-md">
            <h2 className="text-2xl font-bold mb-4">Aplicar Aumento de Precio</h2>
            {aumentoError && (
              <div className="mb-4 p-3 bg-neutral-50 border border-neutral-200 rounded text-neutral-700 text-sm">
                {aumentoError}
              </div>
            )}
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Porcentaje de Aumento
                </label>
                <input
                  type="number"
                  value={aumentoForm.porcentaje_aumento || ""}
                  onChange={(e) =>
                    setAumentoForm({
                      ...aumentoForm,
                      porcentaje_aumento: parseFloat(e.target.value) || 0,
                    })
                  }
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-neutral-500"
                  placeholder="0.0"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Motivo (opcional)
                </label>
                <input
                  type="text"
                  value={aumentoForm.motivo}
                  onChange={(e) => setAumentoForm({ ...aumentoForm, motivo: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-neutral-500"
                  placeholder="Ej: Ajuste de inflación"
                />
              </div>
            </div>
            <div className="flex gap-3 mt-6">
              <button
                onClick={() => setShowAumentoModal(false)}
                className="flex-1 px-4 py-2 bg-gray-300 text-gray-700 rounded hover:bg-gray-400"
              >
                Cancelar
              </button>
              <button
                onClick={aplicarAumento}
                disabled={aumentoLoading}
                className="flex-1 px-4 py-2 bg-neutral-600 text-white rounded hover:bg-neutral-700 disabled:opacity-50"
              >
                {aumentoLoading ? "⏳ Aplicando..." : "✅ Aplicar"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
