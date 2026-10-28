"use client";
import { Share2 } from "lucide-react";
import { registrarEvento, textoOferta, useReferido, waCompartir } from "@/lib/crecimiento";

// "Mandásela a quien tenga perro": comparte la oferta por WhatsApp con link al producto (y el código propio si hay sesión).
export default function BotonCompartirOferta({ id_producto, nombre, precio, className = "" }: { id_producto: number; nombre: string; precio: string; className?: string }) {
  const { codigo } = useReferido();
  return (
    <a href={waCompartir(textoOferta(nombre, precio, id_producto, codigo))} target="_blank" rel="noopener noreferrer"
      onClick={() => registrarEvento("compartir_oferta", id_producto, codigo)}
      title="Compartir oferta por WhatsApp" aria-label={`Compartir oferta de ${nombre} por WhatsApp`}
      className={"inline-flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-semibold " + className}>
      <Share2 size={15} />Compartir
    </a>
  );
}
