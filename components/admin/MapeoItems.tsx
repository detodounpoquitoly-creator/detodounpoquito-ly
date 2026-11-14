'use client';

import { useEffect, useState } from 'react';
import { SUPABASE_KEY } from '@/lib/supabase/key';

export default function MapeoItems() {
  type ItemSinVincularFila = {
    id_item: number; descripcion_original: string; codigo_proveedor: string | null;
    cantidad: string | number | null; precio_unitario: string | number | null; importe: string | number | null;
  };
  const [items, setItems] = useState<ItemSinVincularFila[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchItems = async () => {
      try {
        const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
        const supabaseKey = SUPABASE_KEY;

        if (!supabaseUrl || !supabaseKey) {
          throw new Error('Missing Supabase configuration');
        }

        const url = `${supabaseUrl}/rest/v1/items_compra?estado_coincidencia=eq.SIN_COINCIDENCIA&limit=500`;

        const response = await fetch(url, {
          headers: {
            'apikey': supabaseKey,
            'Authorization': `Bearer ${supabaseKey}`,
            'Content-Type': 'application/json'
          }
        });

        if (!response.ok) {
          throw new Error(`HTTP ${response.status}: ${response.statusText}`);
        }

        const data = await response.json();
        console.log('Items fetched:', data.length);
        setItems(Array.isArray(data) ? data : []);
      } catch (err) {
        console.error('Error fetching items:', err);
        setError(err instanceof Error ? err.message : 'Error desconocido');
      } finally {
        setLoading(false);
      }
    };

    fetchItems();
  }, []);

  if (loading) return (
    <div className="p-6">
      <h2 className="text-2xl font-bold mb-4">Mapeo de Items de Comprobantes</h2>
      <div className="text-center text-gray-500">Cargando ítems...</div>
    </div>
  );

  if (error) return (
    <div className="p-6">
      <h2 className="text-2xl font-bold mb-4">Mapeo de Items de Comprobantes</h2>
      <div className="text-red-600">Error: {error}</div>
    </div>
  );

  return (
    <div className="p-6">
      <h2 className="text-2xl font-bold mb-4">Mapeo de Items de Comprobantes</h2>

      <div className="flex gap-2 mb-6">
        <button className="px-4 py-2 bg-yellow-600 text-white rounded font-semibold">
          Pendientes ({items.length})
        </button>
        <button className="px-4 py-2 bg-gray-300 text-gray-700 rounded">
          Vinculados (0)
        </button>
        <button className="px-4 py-2 bg-gray-300 text-gray-700 rounded">
          Para crear (0)
        </button>
      </div>

      {items.length === 0 ? (
        <div className="border rounded-lg p-8 text-center text-gray-500 bg-gray-50">
          No hay ítems sin vincular.
        </div>
      ) : (
        <div className="space-y-3">
          {items.slice(0, 50).map((item) => (
            <div key={item.id_item} className="border rounded-lg p-4 bg-white hover:bg-gray-50">
              <div className="grid grid-cols-5 gap-4 text-sm">
                <div>
                  <p className="text-gray-600 font-semibold">Descripción</p>
                  <p className="text-gray-900">{item.descripcion_original}</p>
                </div>
                <div>
                  <p className="text-gray-600 font-semibold">Código</p>
                  <p className="text-gray-900">{item.codigo_proveedor || '-'}</p>
                </div>
                <div>
                  <p className="text-gray-600 font-semibold">Cantidad</p>
                  <p className="text-gray-900">{item.cantidad}</p>
                </div>
                <div>
                  <p className="text-gray-600 font-semibold">Precio Unit.</p>
                  <p className="text-gray-900">${item.precio_unitario}</p>
                </div>
                <div>
                  <p className="text-gray-600 font-semibold">Importe</p>
                  <p className="text-gray-900">${item.importe}</p>
                </div>
              </div>
            </div>
          ))}

          {items.length > 50 && (
            <div className="text-center text-sm text-gray-500 mt-6 p-4">
              Mostrando 50 de {items.length} ítems
            </div>
          )}
        </div>
      )}
    </div>
  );
}
