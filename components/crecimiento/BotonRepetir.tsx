"use client";
import { useRouter } from "next/navigation";
import { RotateCcw } from "lucide-react";
import { registrarEvento, sumarAlCarrito } from "@/lib/crecimiento";

// Carga los productos del pedido en el carrito (con los precios de hoy) y abre la tienda con el carrito abierto.
export default function BotonRepetir({ items }: { items: { id_producto: number; cantidad: number }[] }) {
  const router = useRouter();
  if (!items.length) return null;
  return (
    <button onClick={() => { sumarAlCarrito(items); registrarEvento("repetir_pedido"); router.push("/?carrito=1"); }}
      className="mt-3 ml-2 inline-flex items-center gap-1.5 rounded-lg border border-line px-4 py-2 text-sm font-semibold hover:bg-hover">
      <RotateCcw size={15} />Repetir pedido
    </button>
  );
}
