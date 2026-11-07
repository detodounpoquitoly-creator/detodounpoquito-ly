'use client';

import { useState } from 'react';

type ComprobanteAdmin = {
  id_comprobante: number; numero_comprobante: string; fecha_comprobante: string; total_comprobante: number | string | null;
  proveedor?: { razon_social: string } | null; items_compra?: { id_producto: number | null }[] | null;
};

export default function ComprobantesAdmin({ initialData }: { initialData: ComprobanteAdmin[] }) {
  const [comprobantes] = useState(initialData);

  const totalComprobantes = comprobantes.length;
  const totalItems = comprobantes.reduce((sum, c) => sum + (c.items_compra?.length || 0), 0);
  const totalCargado = comprobantes.reduce((sum, c) => sum + (Number(c.total_comprobante) || 0), 0);
  const sinVincular = comprobantes.reduce((sum, c) => 
    sum + (c.items_compra?.filter((i) => !i.id_producto).length || 0), 0
  );

  return (
    <div className="p-6">
      <h1 className="text-3xl font-bold mb-6">Comprobantes Recibidos</h1>
      
      <div className="grid grid-cols-4 gap-4 mb-6">
        <div className="bg-slate-700 p-4 rounded">
          <div className="text-sm text-gray-400">Total comprobantes</div>
          <div className="text-2xl font-bold">{totalComprobantes}</div>
        </div>
        <div className="bg-slate-700 p-4 rounded">
          <div className="text-sm text-gray-400">Total items</div>
          <div className="text-2xl font-bold">{totalItems}</div>
        </div>
        <div className="bg-slate-700 p-4 rounded">
          <div className="text-sm text-gray-400">Total $ cargado</div>
          <div className="text-2xl font-bold">${totalCargado.toLocaleString()}</div>
        </div>
        <div className="bg-slate-700 p-4 rounded">
          <div className="text-sm text-gray-400">Sin vincular</div>
          <div className="text-2xl font-bold text-orange-400">{sinVincular}</div>
        </div>
      </div>

      <input 
        type="text" 
        placeholder="Buscar por proveedor o número..." 
        className="w-full px-4 py-2 rounded bg-slate-800 text-white mb-6 border border-slate-600"
      />

      <div className="grid gap-4">
        {comprobantes.map((c) => (
          <div key={c.id_comprobante} className="border border-slate-700 p-4 rounded">
            <div className="font-bold text-lg">{c.proveedor?.razon_social}</div>
            <div className="text-sm text-gray-400">{c.numero_comprobante} - {c.fecha_comprobante}</div>
            <div className="mt-2 text-white">${Number(c.total_comprobante)?.toLocaleString()}</div>
            <div className="text-xs text-gray-500 mt-1">{c.items_compra?.length || 0} ítems</div>
          </div>
        ))}
      </div>
    </div>
  );
}