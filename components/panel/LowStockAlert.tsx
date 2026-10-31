"use client";
import { useEffect, useState } from "react";
import { supabaseServer } from "@/lib/supabase/server";

type LowStockProduct = {
  id_producto: number;
  nombre: string;
  stock_actual: number;
  stock_minimo: number;
};

export default function LowStockAlert() {
  const [products, setProducts] = useState<LowStockProduct[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function fetchLowStock() {
      try {
        const { data, error } = await fetch("/api/admin/low-stock").then(res => res.json());
        if (error) throw error;
        setProducts(data || []);
      } catch (e) {
        console.error("Error fetching low stock:", e);
      } finally {
        setLoading(false);
      }
    }
    fetchLowStock();
  }, []);

  if (loading || products.length === 0) return null;

  return (
    <div className="mb-6 rounded-lg bg-accent p-4 text-accent-fg shadow-sm border-l-4 border-red-600">
      <div className="flex items-center gap-2 mb-2">
        <span className="text-xl">⚠️</span>
        <h3 className="font-bold">Alerta de Stock Bajo</h3>
      </div>
      <ul className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2 text-sm">
        {products.map(p => (
          <li key={p.id_producto} className="flex justify-between bg-white/20 p-1 px-2 rounded">
            <span>{p.nombre}</span>
            <span className="font-mono font-bold">{p.stock_actual} / {p.stock_minimo}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
