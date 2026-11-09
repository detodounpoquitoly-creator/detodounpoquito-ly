"use client";
import NuevoComprobante from "@/app/panel/proveedores/nuevo-comprobante";
import { useCallback, useEffect, useMemo, useState } from "react";
import { claveTipo, labelTipoComprobante, movimientoDeTipo } from "@/lib/tipos-comprobante";

// ─── Tipos ────────────────────────────────────────────────────────────────────
type Movimiento = "debe" | "haber" | "neutral";
type TipoComp = { id?: number; nombre: string; movimiento: Movimiento; es_custom?: boolean };
type Comp = {
  id_comprobante: number;
  tipo_comprobante: string;
  numero_comprobante: string;
  fecha_comprobante: string;
  total_comprobante: number;
  total_iva: number;
  total_percepciones: number;
  retenciones: number | null;
  estado: string;
  imputa_cta_cte: boolean;
  imputa_stock: boolean;
  accion_cta_cte: string | null; // regla del proveedor + tipo (null = sin regla)
  accion_stock: string | null;
  proveedores: { id_proveedor: number; razon_social: string; condicion_iva: string | null } | null;
};

// Opciones iniciales del desplegable de tipo. Los nombres son los que guarda la base.
const TIPOS_INICIALES: { nombre: string; etiqueta: string }[] = [
  { nombre: "FACTURA_A", etiqueta: "Factura A" },
  { nombre: "TRANSFERENCIA", etiqueta: "Transferencia" },
  { nombre: "RECIBO", etiqueta: "Recibo" },
  { nombre: "NOTA_CREDITO_A", etiqueta: "Nota de crédito A" },
  { nombre: "PRESUPUESTO_X", etiqueta: "Presupuesto X" },
  { nombre: "REMITO_X", etiqueta: "Remito X" },
  { nombre: "NO_VALIDO_FACTURA", etiqueta: "No válido como factura" },
  { nombre: "COMPROBANTE_INTERNO", etiqueta: "Comprobante interno" },
];
const ETIQUETA_INICIAL = Object.fromEntries(TIPOS_INICIALES.map((t) => [t.nombre, t.etiqueta]));

// Carpeta Drive: se muestran todos los tipos excepto listas, catálogos y precios.
const TIPO_EXCLUIDO = /LISTA|CATALOGO|PRECIO/i;

const I = "w-full rounded-md border border-line bg-panel px-3 py-2 text-sm outline-none focus:border-accent";
const BTN = "rounded-md border border-line px-3 py-2 text-sm font-medium hover:bg-hover";
const money = (n: number) => n.toLocaleString("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 2 });
const r2 = (n: number) => Math.round(n * 100) / 100;


export default function GestionComprobantes() {
  // ── Catálogos ──
  const [tipos, setTipos] = useState<TipoComp[]>([]);
  const [comps, setComps] = useState<Comp[]>([]);

  // ── Grilla ──
  const [filtCondicion, setFiltCondicion] = useState("");
  const [filtDesde, setFiltDesde] = useState("");
  const [filtHasta, setFiltHasta] = useState("");
  const [refresco, setRefresco] = useState(0);
  const [msgGrilla, setMsgGrilla] = useState("");
  const [nuevo, setNuevo] = useState(false);

  // ── Balances ──
  const hoy = new Date();
  const [mes, setMes] = useState(`${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, "0")}`);
  const anio = hoy.getFullYear();

  // ─── Carga inicial ───────────────────────────────────────────────────────────
  // La tabla tiene RLS sin políticas: se lee por la API (service role), no desde el cliente del navegador.
  const cargarComps = useCallback(async () => {
    const r = await fetch("/api/admin/comprobantes?limit=5000");
    const j = await r.json().catch(() => null);
    if (!r.ok || !Array.isArray(j)) return setMsgGrilla(j?.error ?? "Error al cargar comprobantes");
    setComps(j as Comp[]);
  }, []);

  const cargarTodo = useCallback(async () => {
    const tRes = await fetch("/api/admin/tipos-comprobante").then((r) => r.json()).catch(() => []);
    if (Array.isArray(tRes)) setTipos(tRes as TipoComp[]);
    await cargarComps();
  }, [cargarComps]);

  useEffect(() => { cargarTodo(); }, [cargarTodo]);

  const etiquetaTipo = (nombre: string) => ETIQUETA_INICIAL[nombre] ?? labelTipoComprobante(nombre);

  const movimientoDe = (nombre: string): Movimiento =>
    tipos.find((t) => t.nombre === nombre)?.movimiento ?? movimientoDeTipo(nombre);

  // ─── Grilla ──────────────────────────────────────────────────────────────────
  const condiciones = useMemo(
    () => [...new Set(comps.map((c) => c.proveedores?.condicion_iva).filter((x): x is string => !!x))].sort(),
    [comps]
  );

  const compsGrilla = useMemo(() => comps.filter((c) => {
    if (TIPO_EXCLUIDO.test(c.tipo_comprobante)) return false;
    if (filtCondicion && c.proveedores?.condicion_iva !== filtCondicion) return false;
    if (filtDesde && c.fecha_comprobante < filtDesde) return false;
    if (filtHasta && c.fecha_comprobante > filtHasta) return false;
    return true;
  }), [comps, filtCondicion, filtDesde, filtHasta]);

  // Sentido de Stock/Cuenta: lo fija la regla del proveedor + tipo (accion_*). Sin regla -> null (va a Revisión).
  const sentidoAccion = (accion: string | null | undefined): "Suma" | "Resta" | null =>
    accion === "suma" ? "Suma" : accion === "resta" ? "Resta" : null;

  // Cada cambio de la grilla pide confirmación antes de guardarse.
  async function cambiarComp(c: Comp, cambios: Partial<Record<"estado" | "imputa_stock" | "imputa_cta_cte", string | boolean>>, etiqueta: string) {
    if (!window.confirm(`¿Confirmar: ${etiquetaTipo(c.tipo_comprobante)} ${c.numero_comprobante} → ${etiqueta}?`)) {
      setRefresco((n) => n + 1);
      return;
    }
    const r = await fetch(`/api/admin/comprobantes/${c.id_comprobante}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(cambios),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      setMsgGrilla(j.error ?? "Error al guardar el cambio");
      setRefresco((n) => n + 1);
      return;
    }
    setMsgGrilla("✓ Cambio guardado.");
    cargarComps();
  }

  // ─── Balances ────────────────────────────────────────────────────────────────
  const vigentes = (lista: Comp[]) => lista.filter((c) => c.estado !== "ANULADO");
  function resumen(lista: Comp[]) {
    const suma = (f: (c: Comp) => number) => r2(lista.reduce((s, c) => s + f(c), 0));
    return {
      facturasA: suma((c) => (claveTipo(c.tipo_comprobante) === "FACTURA_A" ? Number(c.total_comprobante) : 0)),
      ncA: suma((c) => (claveTipo(c.tipo_comprobante) === "NOTA_CREDITO_A" ? Number(c.total_comprobante) : 0)),
      percepcion: suma((c) => Number(c.total_percepciones) || 0),
      retencion: suma((c) => Number(c.retenciones) || 0),
      iva: suma((c) => Number(c.total_iva) || 0),
    };
  }
  const compsMes = useMemo(() => vigentes(comps).filter((c) => c.fecha_comprobante.startsWith(mes)), [comps, mes]);
  const compsAnio = useMemo(() => vigentes(comps).filter((c) => c.fecha_comprobante.startsWith(String(anio))), [comps, anio]);
  const resMes = resumen(compsMes);
  const resAnio = resumen(compsAnio);

  const indicadores = (r: ReturnType<typeof resumen>) => [
    { label: "Total facturas A", valor: r.facturasA },
    { label: "Total notas de crédito A", valor: r.ncA },
    { label: "Total percepción", valor: r.percepcion },
    { label: "Total retención", valor: r.retencion },
    { label: "Total IVA", valor: r.iva },
  ];

  // ─── Render ──────────────────────────────────────────────────────────────────
  return (
    <div className="space-y-6">
      {/* ── 1. Alta: el mismo formulario que Proveedores ── */}
      <div className="flex justify-end">
        <button className={BTN + " border-transparent bg-accent text-accent-fg"} onClick={() => setNuevo(true)}>Cargar comprobante</button>
      </div>
      {nuevo && (
        <NuevoComprobante onCerrar={() => setNuevo(false)} onListo={() => { cargarComps(); setMsgGrilla("✓ Comprobante cargado."); }} />
      )}

      {/* ── 2. Grilla ── */}
      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Grilla de comprobantes</h2>
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-xs text-muted">Tipo de proveedor
            <select className={BTN + " block"} value={filtCondicion} onChange={(e) => setFiltCondicion(e.target.value)}>
              <option value="">Todos</option>
              {condiciones.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </label>
          <label className="text-xs text-muted">Desde
            <input type="date" className={BTN + " block"} value={filtDesde} onChange={(e) => setFiltDesde(e.target.value)} />
          </label>
          <label className="text-xs text-muted">Hasta
            <input type="date" className={BTN + " block"} value={filtHasta} onChange={(e) => setFiltHasta(e.target.value)} />
          </label>
          {(filtCondicion || filtDesde || filtHasta) && (
            <button className={BTN} onClick={() => { setFiltCondicion(""); setFiltDesde(""); setFiltHasta(""); }}>Limpiar</button>
          )}
          <span className="ml-auto self-center text-sm text-muted">{compsGrilla.length} comprobantes</span>
        </div>
        {msgGrilla && <p className="text-sm text-muted">{msgGrilla}</p>}

        <div className="overflow-x-auto rounded-lg border border-line bg-panel">
          <table className="w-full text-sm">
            <thead className="text-left text-muted">
              <tr>
                <th className="p-2">Fecha</th>
                <th className="p-2">Proveedor</th>
                <th className="p-2">Tipo</th>
                <th className="p-2">Número</th>
                <th className="p-2">Estado</th>
                <th className="p-2">Stock</th>
                <th className="p-2">Cuenta</th>
                <th className="p-2 text-right">Importe</th>
              </tr>
            </thead>
            <tbody>
              {compsGrilla.map((c) => {
                const sentidoStock = sentidoAccion(c.accion_stock);
                const sentidoCta = sentidoAccion(c.accion_cta_cte);
                return (
                  <tr key={`${c.id_comprobante}-${refresco}`} className="border-t border-line hover:bg-hover">
                    <td className="p-2 whitespace-nowrap">{new Date(c.fecha_comprobante + "T12:00").toLocaleDateString("es-AR")}</td>
                    <td className="p-2">{c.proveedores?.razon_social ?? "—"}</td>
                    <td className="p-2">{etiquetaTipo(c.tipo_comprobante)}</td>
                    <td className="p-2">{c.numero_comprobante}</td>
                    <td className="p-2">
                      <select className={I + " min-w-28"} value={c.estado === "APROBADO" ? "APROBADO" : "CARGADO"}
                        onChange={(e) => cambiarComp(c, { estado: e.target.value }, e.target.value === "APROBADO" ? "Aprobado" : "Pendiente")}>
                        <option value="CARGADO">Pendiente</option>
                        <option value="APROBADO">Aprobado</option>
                      </select>
                    </td>
                    <td className="p-2">
                      <select className={I + " min-w-28"} value={c.imputa_stock ? "on" : "off"} title={sentidoStock ? undefined : "Sin regla del proveedor para este tipo: va a Revisión"}
                        onChange={(e) => cambiarComp(c, { imputa_stock: e.target.value === "on" }, `Stock: ${e.target.value === "on" ? (sentidoStock ?? "Sin regla") : "Sin acción"}`)}>
                        <option value="off">Sin acción</option>
                        <option value="on" disabled={!sentidoStock}>{sentidoStock ?? "Sin regla (a Revisión)"}</option>
                      </select>
                    </td>
                    <td className="p-2">
                      <select className={I + " min-w-28"} value={c.imputa_cta_cte ? "on" : "off"} title={sentidoCta ? undefined : "Sin regla del proveedor para este tipo: va a Revisión"}
                        onChange={(e) => cambiarComp(c, { imputa_cta_cte: e.target.value === "on" }, `Cuenta: ${e.target.value === "on" ? (sentidoCta ?? "Sin regla") : "Sin acción"}`)}>
                        <option value="off">Sin acción</option>
                        <option value="on" disabled={!sentidoCta}>{sentidoCta ?? "Sin regla (a Revisión)"}</option>
                      </select>
                    </td>
                    <td className="p-2 text-right whitespace-nowrap">{money(Number(c.total_comprobante))}</td>
                  </tr>
                );
              })}
              {!compsGrilla.length && (
                <tr><td className="p-3 text-muted" colSpan={8}>{comps.length ? "Sin resultados." : "Todavía no hay comprobantes."}</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* ── 3. Registros y balances ── */}
      <section className="space-y-4">
        <h2 className="text-lg font-semibold">Registros y balances</h2>

        <div className="rounded-lg border border-line bg-panel p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold">Mensual</p>
            <input type="month" className={BTN} value={mes} onChange={(e) => setMes(e.target.value)} />
          </div>
          <table className="w-full text-sm">
            <tbody>
              {indicadores(resMes).map((i) => (
                <tr key={i.label} className="border-t border-line">
                  <td className="p-2">{i.label}</td>
                  <td className="p-2 text-right font-semibold">{money(i.valor)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="rounded-lg border border-line bg-panel p-4 space-y-3">
          <p className="text-sm font-semibold">Balance parcial {anio}</p>
          <table className="w-full text-sm">
            <tbody>
              {indicadores(resAnio).map((i) => (
                <tr key={i.label} className="border-t border-line">
                  <td className="p-2">{i.label}</td>
                  <td className="p-2 text-right font-semibold">{money(i.valor)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
