"use client";
import { useEffect, useState } from "react";
import Link from "next/link";

type LowStockProduct = {
  id_producto: number;
  nombre: string;
  stock_actual: number;
  stock_minimo: number;
};

const TOPE = 12;

export default function LowStockAlert() {
  const [products, setProducts] = useState<LowStockProduct[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let vivo = true;
    (async () => {
      try {
        const res = await fetch("/api/admin/low-stock");
        const data = await res.json().catch(() => null);
        if (!res.ok || !Array.isArray(data)) throw new Error(data?.error ?? "No se pudo cargar el stock bajo");
        if (vivo) setProducts(data as LowStockProduct[]);
      } catch (e) {
        if (vivo) console.error("Error fetching low stock:", e);
      } finally {
        if (vivo) setLoading(false);
      }
    })();
    return () => { vivo = false; };
  }, []);

  if (loading || products.length === 0) return null;

  const visibles = products.slice(0, TOPE);
  const resto = products.length - visibles.length;

  return (
    <div className="mb-6 rounded-lg bg-accent p-4 text-accent-fg shadow-sm border-l-4 border-neutral-600">
      <div className="flex items-center gap-2 mb-2">
        <span className="text-xl">⚠️</span>
        <h3 className="font-bold">Alerta de Stock Bajo ({products.length})</h3>
      </div>
      <ul className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2 text-sm">
        {visibles.map(p => (
          <li key={p.id_producto} className="flex justify-between bg-white/20 p-1 px-2 rounded">
            <span>{p.nombre}</span>
            <span className="font-mono font-bold">{p.stock_actual} / {p.stock_minimo}</span>
          </li>
        ))}
      </ul>
      {resto > 0 && (
        <Link href="/panel/productos?filtro=stockbajo" className="mt-3 inline-block text-sm font-semibold underline hover:no-underline">
          Ver los {products.length} productos con stock bajo
        </Link>
      )}
    </div>
  );
}
