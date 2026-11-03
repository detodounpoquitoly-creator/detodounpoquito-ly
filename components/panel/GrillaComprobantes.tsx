"use client";
import { useMemo, useState } from "react";
import { labelTipoComprobante, movimientoDeTipo, type Movimiento } from "@/lib/tipos-comprobante";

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
type Campo = "estado" | "imputa_stock" | "imputa_cta_cte";
type Cambios = Partial<Pick<CompGrilla, Campo>>;

// Carpeta Drive: se muestran todos los tipos excepto listas, catálogos y precios.
const TIPO_EXCLUIDO = /LISTA|CATALOGO|PRECIO/i;

const SELECT = "rounded border border-line bg-panel px-2 py-1 text-sm";
const BTN = "rounded-md border border-line px-3 py-1.5 text-sm hover:bg-hover";
const money = (n: number) => n.toLocaleString("es-AR", { style: "currency", currency: "ARS" });
const fecha = (f: string) => new Date(f + "T12:00").toLocaleDateString("es-AR");

// El sentido (Suma o Resta) lo fija el tipo de comprobante: la base guarda solo si imputa o no.
const sentidoDe = (tipo: string): Sentido => {
  const m: Movimiento = movimientoDeTipo(tipo);
  return m === "haber" ? "Resta" : m === "debe" ? "Suma" : null;
};

const valorAccion = (imputa: boolean, sentido: Sentido) => (imputa && sentido ? (sentido === "Resta" ? "resta" : "suma") : "off");

type Fila =
  | { tipo: "comp"; key: string; id: number; fecha: string; idProv: number; prov: string; tipo_: string; etiqueta: string; numero: string; comp: CompGrilla }
  | { tipo: "mov"; key: string; id: number; fecha: string; idProv: number; prov: string; tipo_: string; etiqueta: string; numero: string; importe: number };

export default function GrillaComprobantes({ comps: compsIniciales, movs }: { comps: CompGrilla[]; movs: MovGrilla[] }) {
  const [comps, setComps] = useState(compsIniciales);
  const [filtProv, setFiltProv] = useState("");
  const [filtTipo, setFiltTipo] = useState("");
  const [ordenDesc, setOrdenDesc] = useState(true);
  // Sube cuando se cancela una confirmación: fuerza a redibujar el desplegable con el valor guardado.
  const [version, setVersion] = useState(0);
  const [msg, setMsg] = useState("");

  const compsVisibles = useMemo(() => comps.filter((c) => !TIPO_EXCLUIDO.test(c.tipo_comprobante)), [comps]);

  const filas = useMemo<Fila[]>(() => {
    const deComps: Fila[] = compsVisibles.map((c) => ({
      tipo: "comp", key: `c${c.id_comprobante}`, id: c.id_comprobante, fecha: c.fecha_comprobante,
      idProv: c.id_proveedor, prov: c.proveedores?.razon_social ?? "—", tipo_: c.tipo_comprobante,
      etiqueta: labelTipoComprobante(c.tipo_comprobante), numero: c.numero_comprobante, comp: c,
    }));
    const deMovs: Fila[] = movs.map((m) => ({
      tipo: "mov", key: `m${m.id_movimiento_cc}`, id: m.id_movimiento_cc, fecha: m.fecha_operacion,
      idProv: m.id_proveedor, prov: m.proveedores?.razon_social ?? "—", tipo_: m.tipo,
      etiqueta: m.tipo, numero: m.concepto ?? "—", importe: Number(m.importe),
    }));
    return [...deComps, ...deMovs].sort((a, b) => (a.fecha === b.fecha ? a.id - b.id : a.fecha < b.fecha ? -1 : 1));
  }, [compsVisibles, movs]);

  // Desplegables armados con los datos que llegaron, sin repetir.
  const proveedores = useMemo(() => {
    const m = new Map<number, string>();
    for (const f of filas) m.set(f.idProv, f.prov);
    return [...m.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [filas]);

  const tipos = useMemo(() => [...new Set(filas.map((f) => f.tipo_))].sort(), [filas]);

  const visibles = useMemo(() => {
    const lista = filas.filter((f) => (!filtProv || String(f.idProv) === filtProv) && (!filtTipo || f.tipo_ === filtTipo));
    return ordenDesc ? lista : [...lista].reverse();
  }, [filas, filtProv, filtTipo, ordenDesc]);

  const hayFiltro = !!(filtProv || filtTipo);

  // Cada cambio pide confirmación antes de guardarse.
  async function cambiar(c: CompGrilla, cambios: Cambios, descripcion: string) {
    if (!window.confirm(`¿Confirmar: ${labelTipoComprobante(c.tipo_comprobante)} ${c.numero_comprobante} → ${descripcion}?`)) {
      setVersion((n) => n + 1);
      return;
    }
    setMsg("Guardando…");
    const r = await fetch(`/api/admin/comprobantes/${c.id_comprobante}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(cambios),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      setMsg(j.error ?? "Error al guardar el cambio");
      setVersion((n) => n + 1);
      return;
    }
    setComps((cs) => cs.map((x) => (x.id_comprobante === c.id_comprobante ? { ...x, ...cambios } : x)));
    setMsg("✓ Cambio guardado.");
  }

  function renderEstado(c: CompGrilla) {
    const conocidos = ["PENDIENTE", "APROBADO"];
    return (
      <select className={`${SELECT} w-32`} value={c.estado} aria-label="Estado"
        onChange={(e) => cambiar(c, { estado: e.target.value }, e.target.value === "APROBADO" ? "Estado: Aprobado" : "Estado: Pendiente")}>
        <option value="PENDIENTE">Pendiente</option>
        <option value="APROBADO">Aprobado</option>
        {!conocidos.includes(c.estado) && <option value={c.estado} disabled>{c.estado}</option>}
      </select>
    );
  }

  // Stock y Cuenta: Suma y Resta solo se pueden elegir si coinciden con el sentido del tipo.
  function renderAccion(c: CompGrilla, campo: "imputa_stock" | "imputa_cta_cte", imputa: boolean, etiqueta: string) {
    const sentido = sentidoDe(c.tipo_comprobante);
    const aviso = sentido ? `El sentido lo fija el tipo: ${sentido}` : "Este tipo no tiene sentido: solo Sin acción";
    return (
      <select className={`${SELECT} w-32`} value={valorAccion(imputa, sentido)} aria-label={etiqueta} title={aviso}
        onChange={(e) => {
          const on = e.target.value !== "off";
          const nombre = on ? (e.target.value === "resta" ? "Resta" : "Suma") : "Sin acción";
          cambiar(c, { [campo]: on }, `${etiqueta}: ${nombre}`);
        }}>
        <option value="suma" disabled={sentido !== "Suma"}>Suma</option>
        <option value="resta" disabled={sentido !== "Resta"}>Resta</option>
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
            {tipos.map((t) => <option key={t} value={t}>{labelTipoComprobante(t)}</option>)}
          </select>
        </label>
        {hayFiltro && <button type="button" className={BTN} onClick={() => { setFiltProv(""); setFiltTipo(""); }}>Limpiar</button>}
        <span className="ml-auto self-center text-sm text-muted">{visibles.length} registros</span>
      </div>
      {msg && <p className="text-sm text-muted">{msg}</p>}

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs font-semibold text-muted">
              <th className="p-2">
                <button type="button" className="font-semibold" aria-label="Ordenar por fecha" onClick={() => setOrdenDesc((d) => !d)}>
                  Fecha {ordenDesc ? "▼" : "▲"}
                </button>
              </th>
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
              if (f.tipo === "mov") {
                return (
                  <tr key={`${f.key}-${version}`} className="border-t border-line hover:bg-hover">
                    <td className="p-2 whitespace-nowrap">{fecha(f.fecha)}</td>
                    <td className="p-2">{f.prov}</td>
                    <td className="p-2">{f.etiqueta}</td>
                    <td className="p-2 font-mono">{f.numero}</td>
                    <td className="p-2 text-muted">Movimiento</td>
                    <td className="p-2 text-muted">—</td>
                    <td className="p-2 text-muted">—</td>
                    <td className="p-2 text-right font-mono whitespace-nowrap">{money(f.importe)}</td>
                  </tr>
                );
              }
              const c = f.comp;
              const alerta = !!c.anotaciones_manuscritas;
              return (
                <tr key={`${f.key}-${version}`}
                  className={`border-t border-line hover:bg-hover ${alerta ? "bg-amber-100 dark:bg-amber-900/40 font-medium" : ""}`}>
                  <td className="p-2 whitespace-nowrap">{fecha(c.fecha_comprobante)}</td>
                  <td className="p-2">{f.prov}</td>
                  <td className="p-2">{f.etiqueta}</td>
                  <td className="p-2 font-mono">
                    {c.numero_comprobante}
                    {alerta && <span className="ml-2 rounded bg-amber-500 px-1.5 py-0.5 text-xs font-semibold text-white" title="Tiene anotaciones a mano (lápiz o birome)">✎ a mano</span>}
                  </td>
                  <td className="p-2">{renderEstado(c)}</td>
                  <td className="p-2">{renderAccion(c, "imputa_stock", c.imputa_stock, "Stock")}</td>
                  <td className="p-2">{renderAccion(c, "imputa_cta_cte", c.imputa_cta_cte, "Cuenta corriente")}</td>
                  <td className="p-2 text-right font-mono whitespace-nowrap">{money(Number(c.total_comprobante))}</td>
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
