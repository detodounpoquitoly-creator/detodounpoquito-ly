"use client";
// Historial de comprobantes de un proveedor (Fecha, Número, Importe), con su estado de revisión.
import { useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { Aviso, Modal, fechaCorta, money } from "./ui";
import { labelTipoComprobante } from "@/lib/tipos-comprobante";

type Comp = { id_comprobante: number; fecha_comprobante: string; tipo_comprobante: string; numero_comprobante: string; total_comprobante: number; estado: string };

const ESTILO: Record<string, string> = {
  APROBADO: "bg-neutral-500/10 text-neutral-600 dark:text-neutral-400", REVISAR: "bg-neutral-500/10 text-neutral-600", CARGADO: "bg-line text-muted",
};

export default function HistorialComprobantes({ proveedor, onCerrar }: { proveedor: { id_proveedor: number; razon_social: string }; onCerrar: () => void }) {
  const [comps, setComps] = useState<Comp[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    supabaseBrowser().from("comprobantes_compra")
      .select("id_comprobante, fecha_comprobante, tipo_comprobante, numero_comprobante, total_comprobante, estado")
      .eq("id_proveedor", proveedor.id_proveedor).order("fecha_comprobante", { ascending: false }).order("numero_comprobante", { ascending: false })
      .then(({ data, error }) => { if (error) setError(error.message); else setComps((data ?? []) as Comp[]); });
  }, [proveedor.id_proveedor]);

  const nc = (c: Comp) => c.tipo_comprobante.startsWith("NOTA_CREDITO");
  const total = (comps ?? []).reduce((s, c) => s + (nc(c) ? -1 : 1) * Number(c.total_comprobante), 0);

  return (
    <Modal titulo={`Comprobantes · ${proveedor.razon_social}`} onCerrar={onCerrar}
      subtitulo={comps ? `${comps.length} comprobantes · neto ${money(total)} (las notas de crédito restan)` : undefined}>
      {error && <Aviso>{error}</Aviso>}
      {!comps && !error && <p className="text-sm text-muted">Cargando…</p>}
      {comps?.length === 0 && <p className="text-sm text-muted">Sin comprobantes para este proveedor.</p>}
      {comps && comps.length > 0 && (
        <table className="w-full text-sm">
          <thead><tr className="border-b border-line">
            <th className="px-3 py-2 text-left text-xs font-semibold text-muted">Fecha</th>
            <th className="px-3 py-2 text-left text-xs font-semibold text-muted">Número</th>
            <th className="px-3 py-2 text-right text-xs font-semibold text-muted">Importe</th>
            <th className="px-3 py-2 text-left text-xs font-semibold text-muted">Estado</th>
          </tr></thead>
          <tbody className="divide-y divide-line">
            {comps.map((c) => (
              <tr key={c.id_comprobante} className="hover:bg-hover">
                <td className="px-3 py-2 whitespace-nowrap text-muted">{fechaCorta(c.fecha_comprobante)}</td>
                <td className="px-3 py-2"><span className="text-muted text-xs">{labelTipoComprobante(c.tipo_comprobante)}</span> {c.numero_comprobante}</td>
                <td className={`px-3 py-2 text-right ${nc(c) ? "text-neutral-600 dark:text-neutral-400" : ""}`}>{nc(c) ? "−" : ""}{money(Number(c.total_comprobante))}</td>
                <td className="px-3 py-2"><span className={`rounded-full px-2 py-0.5 text-xs font-medium ${ESTILO[c.estado] ?? "bg-line text-muted"}`}>{c.estado}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Modal>
  );
}
