"use client";
import { useMemo, useState } from "react";
import { TIPOS_COMPROBANTE, labelTipoComprobante } from "@/lib/tipos-comprobante";

// Grilla de comprobantes de la pestaña Comprobantes de Drive. Los datos llegan del servidor;
// los filtros se aplican acá, sin botón. Cada cambio de Estado, Stock o Cuenta pide confirmación.

export type CompGrilla = {
  id_comprobante: number;
  tipo_comprobante: string;
  numero_comprobante: string;
  fecha_comprobante: string;
  total_comprobante: number | string;
  estado: string;
  imputa_stock: boolean;
  imputa_cta_cte: boolean;
  // Lápiz o birome en el papel. Todavía no hay dato de origen: mientras no llegue, la alerta no se muestra.
  anotaciones_manuscritas?: boolean;
  id_proveedor: number;
  // Regla del proveedor + tipo (regla_impacto_proveedor). Null = sin regla: el comprobante va a Revisión.
  accion_cta_cte?: string | null;
  accion_stock?: string | null;
  proveedores: { razon_social: string } | null;
};

export type MovGrilla = {
  id_movimiento_cc: number;
  tipo: string;
  concepto: string | null;
  importe: number | string;
  fecha_operacion: string;
  id_proveedor: number;
  proveedores: { razon_social: string } | null;
};

type Sentido = "Suma" | "Resta" | null;
type Campo = "imputa_stock" | "imputa_cta_cte";
type Cambios = Partial<Pick<CompGrilla, Campo>> & { accion?: "suma" | "resta" | "off" };

// Tipos que pueden aparecer en la grilla, con su nombre en pantalla. Clave: valor guardado en la base.
const TIPOS_GRILLA: Record<string, string> = {
  // Todo el catálogo (lib/tipos-comprobante.ts); los nombres propios de la grilla, abajo, pisan la etiqueta por defecto.
  ...Object.fromEntries(TIPOS_COMPROBANTE.map((t) => [t, labelTipoComprobante(t)])),
  FACTURA_A: "Factura A",
  PAGO: "Pagos",
  TRANSFERENCIA: "Transferencias",
  RECIBO: "Recibos",
  RECIBOS: "Recibos",
  NOTA_CREDITO_A: "Nota de Crédito A",
  PRESUPUESTO_X: "Presupuesto X",
  REMITO_X: "Remito X",
  PRESUPUESTO: "Presupuestos",
  NO_VALIDO_FACTURA: "No válido como factura",
  COMPROBANTE_INTERNO: "Comprobante interno",
};
// Los movimientos de cuenta de la base que entran en la grilla (los demás tipos no están en la lista).
const MOVIMIENTOS_GRILLA = new Set(["PAGO", "TRANSFERENCIA"]);

// Nombre en pantalla de cada estado. Clave: valor guardado en la base. El estado no se elige acá: se aprueba con el botón.
const ESTADOS: Record<string, string> = {
  APROBADO: "Procesado",
  PENDIENTE: "En revisión",
  DESCARTADO: "Descartar",
};

// Anulados y dudas abiertas entran en la grilla aunque su tipo no esté en la lista.
const ESTADOS_SIEMPRE_VISIBLES = new Set(["ANULADO", "REVISAR"]);
const etiquetaTipo = (tipo: string) => TIPOS_GRILLA[tipo] ?? labelTipoComprobante(tipo);

const SELECT = "rounded border border-line bg-panel px-2 py-1 text-sm";
const BTN = "rounded-md border border-line px-3 py-1.5 text-sm hover:bg-hover";
const money = (n: number) => n.toLocaleString("es-AR", { style: "currency", currency: "ARS" });
const fecha = (f: string) => new Date(f + "T12:00").toLocaleDateString("es-AR");

// El sentido (Suma o Resta) lo fija la regla del proveedor + tipo (accion_*), no el tipo. Sin regla -> null.
const sentidoAccion = (accion: string | null | undefined): Sentido =>
  accion === "suma" ? "Suma" : accion === "resta" ? "Resta" : null;

const valorAccion = (imputa: boolean, sentido: Sentido) => (imputa && sentido ? (sentido === "Resta" ? "resta" : "suma") : "off");

type Fila = { key: string; id: number; fecha: string; idProv: number; prov: string; tipo: string; numero: string; comp: CompGrilla | null; importe: number };

export default function GrillaComprobantes({ comps: compsIniciales, movs }: { comps: CompGrilla[]; movs: MovGrilla[] }) {
  const [comps, setComps] = useState(compsIniciales);
  const [filtProv, setFiltProv] = useState("");
  const [filtTipo, setFiltTipo] = useState("");
  // Sube cuando se cancela una confirmación: fuerza a redibujar el desplegable con el valor guardado.
  const [version, setVersion] = useState(0);
  const [msg, setMsg] = useState("");

  // Más reciente primero; a igual fecha, el id más alto arriba.
  const filas = useMemo<Fila[]>(() => {
    const deComps: Fila[] = comps
      .filter((c) => c.tipo_comprobante in TIPOS_GRILLA || ESTADOS_SIEMPRE_VISIBLES.has(c.estado))
      .map((c) => ({
        key: `c${c.id_comprobante}`, id: c.id_comprobante, fecha: c.fecha_comprobante,
        idProv: c.id_proveedor, prov: c.proveedores?.razon_social ?? "—", tipo: etiquetaTipo(c.tipo_comprobante),
        numero: c.numero_comprobante, comp: c, importe: Number(c.total_comprobante),
      }));
    const deMovs: Fila[] = movs
      .filter((m) => MOVIMIENTOS_GRILLA.has(m.tipo))
      .map((m) => {
        // Las transferencias vienen cargadas como PAGO y el concepto dice "Transferencias": el concepto manda.
        const esTransferencia = m.tipo === "TRANSFERENCIA" || /transferencia/i.test(m.concepto ?? "");
        return {
          key: `m${m.id_movimiento_cc}`, id: m.id_movimiento_cc, fecha: m.fecha_operacion,
          idProv: m.id_proveedor, prov: m.proveedores?.razon_social ?? "—",
          tipo: esTransferencia ? "Transferencias" : TIPOS_GRILLA[m.tipo],
          // Número de la transferencia: el concepto lo trae después de la palabra (ej. "Transferencias 174411668036").
          numero: m.concepto?.match(/transferencias?\s+([\d-]+)/i)?.[1] ?? "", comp: null, importe: Number(m.importe),
        };
      });
    return [...deComps, ...deMovs].sort((a, b) => (a.fecha === b.fecha ? b.id - a.id : a.fecha < b.fecha ? 1 : -1));
  }, [comps, movs]);

  // Desplegables armados con los datos que llegaron, sin repetir.
  const proveedores = useMemo(() => {
    const m = new Map<number, string>();
    for (const f of filas) m.set(f.idProv, f.prov);
    return [...m.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [filas]);

  const visibles = useMemo(
    () => filas.filter((f) => (!filtProv || String(f.idProv) === filtProv) && (!filtTipo || f.tipo === filtTipo)),
    [filas, filtProv, filtTipo]
  );

  const hayFiltro = !!(filtProv || filtTipo);

  // Cada cambio pide confirmación antes de guardarse. Un efecto (cuenta o stock) es la regla del proveedor para ese
  // tipo: se guarda solo la regla (aprobar_comprobante la lee al aprobar); no se tocan los efectos ya aplicados.
  async function cambiar(c: CompGrilla, cambios: Cambios, descripcion: string) {
    if (!window.confirm(`¿Confirmar: ${etiquetaTipo(c.tipo_comprobante)} ${c.numero_comprobante} → ${descripcion}?`)) {
      setVersion((n) => n + 1);
      return;
    }
    setMsg("Guardando…");
    const err = await guardarRegla(c, cambios);
    if (err) { setMsg(err); setVersion((n) => n + 1); return; }
    const accionCta = cambios.imputa_cta_cte !== undefined ? (cambios.imputa_cta_cte ? (cambios.accion ?? c.accion_cta_cte ?? "suma") : "sin_accion") : c.accion_cta_cte;
    const accionStk = cambios.imputa_stock !== undefined ? (cambios.imputa_stock ? (cambios.accion ?? c.accion_stock ?? "suma") : "sin_accion") : c.accion_stock;
    setComps((cs) => cs.map((x) => (x.id_comprobante === c.id_comprobante ? { ...x, ...cambios, accion_cta_cte: accionCta, accion_stock: accionStk } : x)));
    setMsg("✓ Regla del proveedor guardada para este tipo: se aplica al aprobar.");
  }

  // Aprobar único: /aprobar → aprobar_comprobante (cuenta, stock y costo según la regla).
  async function aprobar(c: CompGrilla) {
    if (!window.confirm(`¿Aprobar ${etiquetaTipo(c.tipo_comprobante)} ${c.numero_comprobante}? Aplica cuenta, stock y costo según la regla del proveedor.`)) return;
    setMsg("Aprobando…");
    const r = await fetch(`/api/admin/comprobantes/${c.id_comprobante}/aprobar`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ aprobar: true }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setMsg(j.error ?? "No se pudo aprobar"); return; }
    setComps((cs) => cs.map((x) => (x.id_comprobante === c.id_comprobante ? { ...x, estado: "APROBADO" } : x)));
    setMsg(`✓ Aprobado. ${((j.pasos ?? []) as { detalle: string }[]).map((p) => p.detalle).join(" · ")}`);
  }

  // Guarda la regla proveedor + tipo con el sentido elegido en la fila.
  async function guardarRegla(c: CompGrilla, cambios: Cambios): Promise<string | null> {
    const accionCta = cambios.imputa_cta_cte !== undefined
      ? (cambios.imputa_cta_cte ? (cambios.accion ?? c.accion_cta_cte ?? "suma") : "sin_accion")
      : (c.accion_cta_cte ?? "sin_accion");
    const accionStk = cambios.imputa_stock !== undefined
      ? (cambios.imputa_stock ? (cambios.accion ?? c.accion_stock ?? "suma") : "sin_accion")
      : (c.accion_stock ?? "sin_accion");
    try {
      const r = await fetch("/api/revision/accion", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id_proveedor: c.id_proveedor, tipo_comprobante: c.tipo_comprobante, accion_cta_cte: accionCta, accion_stock: accionStk, motivo: "Efecto fijado desde Drive (grilla de comprobantes)" }),
      });
      if (!r.ok) return ((await r.json().catch(() => ({}))) as { error?: string }).error ?? "No se pudo guardar la regla";
      return null;
    } catch (e) { return e instanceof Error ? e.message : "No se pudo guardar la regla"; }
  }

  function renderEstado(c: CompGrilla) {
    return (
      <span className="flex items-center gap-2">
        <span className="text-sm">{ESTADOS[c.estado] ?? c.estado}</span>
        {["BORRADOR", "CARGADO", "REVISAR", "PENDIENTE"].includes(c.estado) && (
          <button type="button" className={BTN} onClick={() => aprobar(c)}>Aprobar</button>
        )}
      </span>
    );
  }

  // Stock y Cuenta: el sentido elegido en la fila queda guardado como regla del proveedor (para todos sus comprobantes del tipo).
  function renderAccion(c: CompGrilla, campo: "imputa_stock" | "imputa_cta_cte", imputa: boolean, etiqueta: string) {
    const sentido = sentidoAccion(campo === "imputa_stock" ? c.accion_stock : c.accion_cta_cte);
    const aviso = sentido ? `Regla del proveedor: ${sentido}. Cambiándola acá se guarda para todos sus comprobantes de este tipo.` : "Sin regla del proveedor para este tipo: elegí Suma o Resta y queda guardada.";
    return (
      <select className={`${SELECT} w-32`} value={valorAccion(imputa, sentido)} aria-label={etiqueta} title={aviso}
        onChange={(e) => {
          const on = e.target.value !== "off";
          const nombre = on ? (e.target.value === "resta" ? "Resta" : "Suma") : "Sin acción";
          cambiar(c, { [campo]: on, accion: e.target.value as "suma" | "resta" | "off" }, `${etiqueta}: ${nombre}`);
        }}>
        <option value="suma">Suma</option>
        <option value="resta">Resta</option>
        <option value="off">Sin acción</option>
      </select>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-end gap-2">
        <label className="text-xs text-muted">Proveedor
          <select className={`${SELECT} ml-1 w-56`} value={filtProv} onChange={(e) => setFiltProv(e.target.value)}>
            <option value="">Todos los proveedores</option>
            {proveedores.map(([id, nombre]) => <option key={id} value={id}>{nombre}</option>)}
          </select>
        </label>
        <label className="text-xs text-muted">Tipo
          <select className={`${SELECT} ml-1 w-44`} value={filtTipo} onChange={(e) => setFiltTipo(e.target.value)}>
            <option value="">Todos los tipos</option>
            {Object.values(TIPOS_GRILLA).map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </label>
        {hayFiltro && <button type="button" className={BTN} onClick={() => { setFiltProv(""); setFiltTipo(""); }}>Limpiar</button>}
      </div>
      {msg && <p className="text-sm text-muted">{msg}</p>}

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs font-semibold text-muted">
              <th className="p-2">Fecha</th>
              <th className="p-2">Proveedor</th>
              <th className="p-2">Tipo</th>
              <th className="p-2">Número</th>
              <th className="p-2">Estado</th>
              <th className="p-2">Stock</th>
              <th className="p-2">Cuenta corriente</th>
              <th className="p-2 text-right">Importe</th>
            </tr>
          </thead>
          <tbody>
            {visibles.map((f) => {
              const c = f.comp;
              if (!c) {
                // Movimiento de cuenta (pago o transferencia, haber): no tiene estado ni acción de stock propios en la base.
                return (
                  <tr key={f.key} className="border-t border-line hover:bg-hover">
                    <td className="p-2 whitespace-nowrap">{fecha(f.fecha)}</td>
                    <td className="p-2">{f.prov}</td>
                    <td className="p-2">{f.tipo}</td>
                    <td className="p-2 font-mono">{f.numero}</td>
                    <td className="p-2"><select disabled className={`${SELECT} w-36`} value="APROBADO" aria-label="Estado"><option value="APROBADO">Procesado</option></select></td>
                    <td className="p-2"><select disabled className={`${SELECT} w-32`} value="off" aria-label="Stock"><option value="off">Sin acción</option></select></td>
                    <td className="p-2"><select disabled className={`${SELECT} w-32`} value="resta" aria-label="Cuenta corriente"><option value="resta">Resta</option></select></td>
                    <td className="p-2 text-right font-mono whitespace-nowrap">{money(f.importe)}</td>
                  </tr>
                );
              }
              const alerta = !!c.anotaciones_manuscritas;
              return (
                <tr key={`${f.key}-${version}`}
                  className={`border-t border-line hover:bg-hover ${alerta ? "bg-neutral-100 dark:bg-neutral-900/40 font-medium" : ""}`}>
                  <td className="p-2 whitespace-nowrap">{fecha(c.fecha_comprobante)}</td>
                  <td className="p-2">{f.prov}</td>
                  <td className="p-2">{f.tipo}</td>
                  <td className="p-2 font-mono">
                    {c.numero_comprobante}
                    {alerta && <span className="ml-2 rounded bg-neutral-500 px-1.5 py-0.5 text-xs font-semibold text-white" title="Tiene anotaciones a mano (lápiz o birome)">✎ a mano</span>}
                  </td>
                  <td className="p-2">{renderEstado(c)}</td>
                  <td className="p-2">{renderAccion(c, "imputa_stock", c.imputa_stock, "Stock")}</td>
                  <td className="p-2">{renderAccion(c, "imputa_cta_cte", c.imputa_cta_cte, "Cuenta corriente")}</td>
                  <td className="p-2 text-right font-mono whitespace-nowrap">{money(f.importe)}</td>
                </tr>
              );
            })}
            {!visibles.length && (
              <tr><td className="p-3 text-muted" colSpan={8}>{filas.length ? "Sin resultados." : "Todavía no hay comprobantes."}</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
