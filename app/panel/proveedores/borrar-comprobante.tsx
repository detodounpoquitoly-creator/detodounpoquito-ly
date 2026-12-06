"use client";
// Botón "Borrar" de un comprobante. Antes de borrar muestra cuánto cambia la deuda y qué stock se revierte.
import { useState } from "react";
import { btn } from "./ui";

type Previa = {
  numero: string; tipo: string; deuda_actual: number; deuda_cambio: number; deuda_final: number;
  movimientos_cc: number; pagos_conservados: number; movimientos_stock: number; ingresos_en_espera: number;
  stock: { id_producto: number; nombre: string; cambio: number; en_espera: number; stock_actual: number; stock_final: number; contado_despues: boolean }[];
  costos_aplicados: boolean; bloqueo: string | null; aviso: string | null;
};

const money = (n: number) => new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS" }).format(Number(n) || 0);
const cant = (n: number) => new Intl.NumberFormat("es-AR", { maximumFractionDigits: 3 }).format(Number(n) || 0);

export default function BorrarComprobante({ id, onListo }: { id: number; onListo: () => void }) {
  // null = cerrado. previa null = la base todavía no puede calcular el detalle (falta la migración).
  const [confirmar, setConfirmar] = useState<{ previa: Previa | null } | null>(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function abrir() {
    setCargando(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/comprobantes/${id}/borrar-previa`);
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error ?? `Error ${res.status}`);
      setConfirmar({ previa: j.disponible ? j.previa : null });
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo preparar el borrado");
    } finally {
      setCargando(false);
    }
  }

  async function borrar() {
    setCargando(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/comprobantes/${id}`, { method: "DELETE" });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error ?? `Error ${res.status}`);
      setConfirmar(null);
      onListo();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo borrar");
      setConfirmar(null);
    } finally {
      setCargando(false);
    }
  }

  const p = confirmar?.previa;

  return (
    <span className="inline-flex flex-col items-end gap-1">
      <button type="button" onClick={abrir} disabled={cargando || !!confirmar} className={btn + " text-xs text-neutral-600"}>
        {cargando && !confirmar ? "…" : "Borrar"}
      </button>
      {error && <span role="alert" className="max-w-[16rem] text-right text-xs text-neutral-600">{error}</span>}
      {confirmar && (
        <span className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <span role="dialog" aria-modal="true" aria-label="Confirmar borrado" className="block max-h-[85vh] w-full max-w-lg space-y-2 overflow-y-auto whitespace-normal rounded-xl border border-line bg-panel p-4 text-left text-sm">
            <span className="block text-base font-bold">¿Borrar el comprobante{p ? ` ${p.tipo} ${p.numero}` : ""}?</span>
            {p ? (
              <>
                <span className="block">
                  <b>Deuda con el proveedor:</b>{" "}
                  {Math.abs(p.deuda_cambio) < 0.005
                    ? `no cambia (${money(p.deuda_actual)}).`
                    : `${p.deuda_cambio > 0 ? "sube" : "baja"} ${money(Math.abs(p.deuda_cambio))}: de ${money(p.deuda_actual)} a ${money(p.deuda_final)}.`}
                </span>
                {p.pagos_conservados > 0 && <span className="block text-muted">Hay {p.pagos_conservados} pago(s) o nota(s) cargados a mano con este número: no se borran.</span>}
                <span className="block"><b>Stock:</b> se revierten {p.movimientos_stock} movimiento(s) y se quitan {p.ingresos_en_espera} ingreso(s) en espera.</span>
                {p.stock.length > 0 && (
                  <span className="block">
                    {p.stock.map((s) => (
                      <span key={s.id_producto} className="block text-xs">
                        • {s.nombre}:{" "}
                        {Number(s.cambio) !== 0 && `${Number(s.cambio) > 0 ? "+" : ""}${cant(s.cambio)} (de ${cant(s.stock_actual)} a ${cant(s.stock_final)})`}
                        {Number(s.en_espera) !== 0 && ` en espera ${cant(s.en_espera)} (se quita)`}
                        {s.contado_despues && <b className="text-accent"> · ojo: se contó a mano después de este ingreso, revisá el stock</b>}
                      </span>
                    ))}
                  </span>
                )}
                {p.costos_aplicados && <span className="block text-muted">Los costos y precios de los productos no cambian al borrar.</span>}
                {p.aviso && <span className="block font-semibold text-accent">{p.aviso}</span>}
                {p.bloqueo && <span className="block font-semibold text-neutral-600">No se puede borrar: {p.bloqueo}</span>}
              </>
            ) : (
              <span className="block">
                Todavía no se puede calcular el detalle (falta correr la actualización de la base). Si el comprobante movió stock no se va a borrar;
                si no, se borra junto con su movimiento de cuenta corriente.
              </span>
            )}
            <span className="block font-semibold">Esto no se puede deshacer.</span>
            <span className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={() => setConfirmar(null)} disabled={cargando} className={btn}>Cancelar</button>
              {!p?.bloqueo && (
                <button type="button" onClick={borrar} disabled={cargando} className="rounded-md bg-neutral-600 px-3 py-2 font-medium text-white hover:bg-neutral-700 disabled:opacity-50">
                  {cargando ? "Borrando…" : "Sí, borrar"}
                </button>
              )}
            </span>
          </span>
        </span>
      )}
    </span>
  );
}
