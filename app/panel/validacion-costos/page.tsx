'use client';
import { useState } from 'react';
interface ValidacionCosto {
  id_producto: number;
  codigo_interno: string;
  nombre: string;
  costo_bd: number;
  costo_comprobante: number;
  diferencia_pct: number;
  tiene_descrepancia: boolean;
  ultimo_comprobante_fecha: string;
}
export default function ValidacionCostosPage() {
  const [datos, setDatos] = useState<ValidacionCosto[]>([]);
  const [loading, setLoading] = useState(false);
  const [soloDescrepancias, setSoloDescrepancias] = useState(true);
  const [stats, setStats] = useState({ total: 0, conDescrepancia: 0 });
  const [error, setError] = useState<string | null>(null);
  const validarCostos = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/validar-costos', { method: 'POST' });
      if (!res.ok) throw new Error(`Error ${res.status}`);
      const result = await res.json();
      setDatos(result.items);
      setStats({ total: result.total, conDescrepancia: result.conDescrepancia });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error');
    } finally {
      setLoading(false);
    }
  };
  const itemsMostrados = soloDescrepancias ? datos.filter(d => d.tiene_descrepancia) : datos;
  return (
    <div className="p-6 bg-white">
      <h1 className="text-3xl font-bold mb-2">Validación de Costos</h1>
      <p className="text-gray-600 mb-6">Compara costos en BD vs comprobantes</p>
      <div className="mb-6 flex gap-4 items-center">
        <button onClick={validarCostos} disabled={loading} className="px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50">
          {loading ? '⏳ Validando...' : '🔍 Validar todos'}
        </button>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={soloDescrepancias} onChange={(e) => setSoloDescrepancias(e.target.checked)} />
          <span>Solo descrepancias</span>
        </label>
      </div>
      {error && <div className="mb-4 p-4 bg-red-50 border border-red-200 rounded text-red-700">❌ {error}</div>}
      {stats.total > 0 && (
        <div className="mb-6 p-4 bg-gray-50 rounded border border-gray-200">
          <div className="grid grid-cols-2 gap-4">
            <div><p className="text-sm text-gray-600">Total</p><p className="text-2xl font-bold">{stats.total}</p></div>
            <div><p className="text-sm text-gray-600">Descrepancia</p><p className="text-2xl font-bold text-red-600">{stats.conDescrepancia}</p></div>
          </div>
        </div>
      )}
      {itemsMostrados.length > 0 && (
        <table className="w-full text-sm">
          <thead className="bg-gray-100 border-b">
            <tr>
              <th className="px-4 py-3 text-left">Código</th>
              <th className="px-4 py-3 text-left">Nombre</th>
              <th className="px-4 py-3 text-right">Costo BD</th>
              <th className="px-4 py-3 text-right">Comprobante</th>
              <th className="px-4 py-3 text-right">% Dif</th>
              <th className="px-4 py-3 text-center">Estado</th>
            </tr>
          </thead>
          <tbody>
            {itemsMostrados.map((item) => (
              <tr key={item.id_producto} className={item.tiene_descrepancia ? 'bg-red-50' : ''}>
                <td className="px-4 py-3">{item.codigo_interno}</td>
                <td className="px-4 py-3">{item.nombre}</td>
                <td className="px-4 py-3 text-right">${(item.costo_bd || 0).toFixed(2)}</td>
                <td className="px-4 py-3 text-right">${(item.costo_comprobante || 0).toFixed(2)}</td>
                <td className="px-4 py-3 text-right">{item.diferencia_pct ? `${item.diferencia_pct.toFixed(2)}%` : '-'}</td>
                <td className="px-4 py-3 text-center">{item.tiene_descrepancia ? <span className="text-red-600 font-bold">🔴</span> : <span className="text-green-600 font-bold">✅</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {!loading && datos.length === 0 && !error && <div className="text-center py-12 text-gray-500">Hacé clic en &quot;Validar todos&quot;</div>}
    </div>
  );
}