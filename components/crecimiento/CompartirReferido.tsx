"use client";
import { useState } from "react";
import { Gift } from "lucide-react";
import { linkTienda, registrarEvento, textoRecomendacion, useReferido, waCompartir } from "@/lib/crecimiento";

// Tarjeta para recomendar la tienda con el código propio. `origen`: dónde se mostró (para la medición).
export default function CompartirReferido({ origen = "compartir_codigo", titulo }: { origen?: "compartir_compra" | "compartir_codigo"; titulo?: string }) {
  const { codigo, pct } = useReferido();
  const [copiado, setCopiado] = useState(false);
  if (!codigo) return null;
  const link = linkTienda({ ref: codigo });
  async function copiar() {
    try { await navigator.clipboard.writeText(link); setCopiado(true); registrarEvento(origen, null, codigo); } catch {}
  }
  return (
    <div className="rounded-xl border border-accent/30 bg-accent/5 p-4 text-sm print:hidden">
      <p className="flex items-center gap-2 font-semibold"><Gift size={16} className="text-accent" />{titulo ?? "¿Conocés a alguien con mascota?"}</p>
      <p className="mt-1 text-muted">
        {pct > 0
          ? <>Pasale tu link: tiene <b className="text-fg">{pct}% de descuento</b> en su primer pedido y, cuando lo pague, vos tenés <b className="text-fg">{pct}%</b> en tu próximo pedido.</>
          : <>Pasale el link de la tienda.</>}
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <a href={waCompartir(textoRecomendacion(codigo, pct))} target="_blank" rel="noopener noreferrer" onClick={() => registrarEvento(origen, null, codigo)}
          className="rounded-lg bg-[#25D366] px-4 py-2 font-semibold text-white hover:brightness-95">Compartir por WhatsApp</a>
        <button onClick={copiar} className="rounded-lg border border-line px-3 py-2 hover:bg-hover">{copiado ? "¡Link copiado!" : "Copiar link"}</button>
        <span className="text-xs text-muted">Tu código: <b className="font-mono">{codigo}</b></span>
      </div>
    </div>
  );
}
