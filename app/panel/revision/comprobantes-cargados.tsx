"use client";
import { useMemo, useState } from "react";

export type CompCargado = {
  id_comprobante: number;
  tipo_comprobante: string;
  numero_comprobante: string;
  fecha_comprobante: string;
  total_comprobante: string;
  id_proveedor: number;
  estado: string;
  razon_social: string;
  nota_revision: string | null;
  items: number;
  sin_vincular: number;
  falta_accion: boolean;
  regla_parcial_falta: "cuenta corriente" | "stock" | null;
};

type Accion = "suma" | "resta" | "sin_accion";
const OPCIONES_ACCION: { value: Accion; label: string }[] = [
  { value: "suma", label: "Suma" },
  { value: "resta", label: "Resta" },
  { value: "sin_accion", label: "Sin acción" },
];

const money = (n: string) =>
  Number(n).toLocaleString("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 });
const btn = "rounded-md border border-line px-3 py-1.5 text-sm hover:bg-hover disabled:opacity-50";
const btnGreen = "rounded-md border border-green-500/40 bg-green-500/10 px-3 py-1.5 text-sm font-medium text-green-700 dark:text-green-400 hover:bg-green-500/20 disabled:opacity-50";
const selAccion = "rounded-md border border-line bg-panel px-2 py-1.5 text-sm outline-none focus:border-accent";

function Fila({
  c,
  onAprobado,
  onAccion,
}: {
  c: CompCargado;
  onAprobado: (id: number) => void;
  onAccion: (idProveedor: number, tipo: string) => void;
}) {
  const [accCta, setAccCta] = useState<Accion | "">("");
  const [accStock, setAccStock] = useState<Accion | "">("");
  const [guardandoAccion, setGuardandoAccion] = useState(false);
  const [errorAccion, setErrorAccion] = useState("");
  const [motivoAccion, setMotivoAccion] = useState("");
  const [nota, setNota] = useState(c.nota_revision ?? "");
  const [guardada, setGuardada] = useState(c.nota_revision ?? "");
  const [estadoNota, setEstadoNota] = useState<"" | "guardando" | "ok" | "error">("");
  const [errorNota, setErrorNota] = useState("");
  const [aprobando, setAprobando] = useState(false);
  const [errorAprobar, setErrorAprobar] = useState("");

  const listo = c.sin_vincular === 0;

  async function guardarAccion() {
    if (!accCta || !accStock) return;
    setGuardandoAccion(true);
    setErrorAccion("");
    const r = await fetch("/api/revision/accion", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id_proveedor: c.id_proveedor,
        tipo_comprobante: c.tipo_comprobante,
        accion_cta_cte: accCta,
        accion_stock: accStock,
        motivo: motivoAccion.trim() || null,
      }),
    });
    const j = await r.json().catch(() => ({}));
    setGuardandoAccion(false);
    if (!r.ok) { setErrorAccion(j.error ?? "No se pudo guardar la acción"); return; }
    onAccion(c.id_proveedor, c.tipo_comprobante);
  }

  async function guardar() {
    setEstadoNota("guardando");
    const r = await fetch("/api/revision/nota", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id_comprobante: c.id_comprobante, nota }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setErrorNota(j.error ?? "Error"); setEstadoNota("error"); return; }
    setGuardada(nota.trim());
    setEstadoNota("ok");
  }

  async function aprobar() {
    setAprobando(true);
    setErrorAprobar("");
    const r = await fetch("/api/revision/aprobar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id_comprobante: c.id_comprobante }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setErrorAprobar(j.error ?? "Error al aprobar"); setAprobando(false); return; }
    onAprobado(c.id_comprobante);
  }

  return (
    <div className="rounded-md border border-line bg-panel p-3 space-y-2">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="font-semibold text-sm">{c.razon_social}</p>
          <p className="text-xs text-muted mt-0.5">
            {c.tipo_comprobante} {c.numero_comprobante} · {new Date(c.fecha_comprobante + "T00:00:00").toLocaleDateString("es-AR")}
            {" · "}{c.items} ítem{c.items !== 1 ? "s" : ""}
            {c.estado === "REVISAR" && <span className="text-amber-600 dark:text-amber-400"> · a revisar</span>}
            {c.sin_vincular > 0 && (
              <span className="text-amber-600 dark:text-amber-400"> · {c.sin_vincular} sin vincular</span>
            )}
            {listo && (
              <span className="text-green-600 dark:text-green-400"> · todos vinculados ✓</span>
            )}
          </p>
        </div>
        <p className="text-sm font-semibold">{money(c.total_comprobante)}</p>
      </div>

      {c.falta_accion && (
        <div className="rounded-md border border-amber-500/40 bg-amber-500/5 p-2 space-y-2">
          <p className="text-xs text-amber-700 dark:text-amber-400">
            {c.regla_parcial_falta
              ? `Regla incompleta: falta la acción de ${c.regla_parcial_falta} para ${c.razon_social} con tipo ${c.tipo_comprobante}. Completala para que los comprobantes de este tipo se clasifiquen bien.`
              : `Sin acción para este proveedor y tipo. La acción queda guardada para todos los comprobantes de ${c.razon_social} con tipo ${c.tipo_comprobante}.`}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <label className="text-xs text-muted flex items-center gap-1.5">
              Cuenta corriente
              <select className={selAccion} value={accCta} onChange={(e) => setAccCta(e.target.value as Accion | "")}>
                <option value="">Elegí…</option>
                {OPCIONES_ACCION.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </label>
            <label className="text-xs text-muted flex items-center gap-1.5">
              Stock
              <select className={selAccion} value={accStock} onChange={(e) => setAccStock(e.target.value as Accion | "")}>
                <option value="">Elegí…</option>
                {OPCIONES_ACCION.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </label>
            <input
              className={selAccion}
              maxLength={200}
              placeholder="Motivo (opcional)"
              value={motivoAccion}
              onChange={(e) => setMotivoAccion(e.target.value)}
            />
            <button className={btn} disabled={guardandoAccion || !accCta || !accStock} onClick={guardarAccion}>
              {guardandoAccion ? "Guardando…" : "Guardar acción"}
            </button>
            {errorAccion && <span className="text-xs text-red-500">{errorAccion}</span>}
          </div>
        </div>
      )}

      <textarea
        className="w-full rounded-md border border-line bg-panel px-3 py-2 text-sm outline-none focus:border-accent"
        rows={2}
        maxLength={2000}
        placeholder="Aclaración o solución a realizar con este comprobante…"
        value={nota}
        onChange={(e) => { setNota(e.target.value); setEstadoNota(""); }}
      />

      <div className="flex flex-wrap items-center gap-2">
        <button
          className={btn}
          disabled={estadoNota === "guardando" || nota.trim() === guardada}
          onClick={guardar}
        >
          {estadoNota === "guardando" ? "Guardando…" : "Guardar nota"}
        </button>

        {/* Ir a mapeo filtrado por proveedor */}
        <a
          href={`/panel/mapeo?proveedor=${c.id_proveedor}`}
          className={btn + " inline-block text-center"}
        >
          Ver en mapeo
        </a>

        {/* Aprobar (solo si no hay ítems sin vincular) */}
        {listo && (
          <button className={btnGreen} disabled={aprobando} onClick={aprobar}>
            {aprobando ? "Aprobando…" : "✓ Aprobar"}
          </button>
        )}

        {estadoNota === "ok" && <span className="text-xs text-green-600 dark:text-green-400">✓ Nota guardada</span>}
        {estadoNota === "error" && <span className="text-xs text-red-500">{errorNota}</span>}
        {errorAprobar && <span className="text-xs text-red-500">{errorAprobar}</span>}
      </div>
    </div>
  );
}

export default function ComprobantesCargados({
  comprobantes: inicial,
  errorAcciones,
}: {
  comprobantes: CompCargado[];
  errorAcciones?: string | null;
}) {
  const [comprobantes, setComprobantes] = useState(inicial);
  const [tipo, setTipo] = useState("");
  const [prov, setProv] = useState("");
  const [acc, setAcc] = useState<"" | "falta" | "con">("");

  function handleAprobado(id: number) {
    setComprobantes((prev) => prev.filter((c) => c.id_comprobante !== id));
  }

  // Al guardar una acción, vale para todos los comprobantes de ese proveedor + tipo.
  // Intención: al guardar, se quita falta_accion de TODAS las filas del proveedor+tipo, también de las que
  // no están visibles por los filtros. Es el comportamiento correcto (la regla es por proveedor+tipo).
  // No optimizar a "solo visibles": dejaría filas ocultas marcadas como sin acción.
  function handleAccion(idProveedor: number, tipoComp: string) {
    setComprobantes((prev) =>
      prev.map((c) => (c.id_proveedor === idProveedor && c.tipo_comprobante === tipoComp ? { ...c, falta_accion: false, regla_parcial_falta: null } : c))
    );
  }

  const tipos = useMemo(() => Array.from(new Set(comprobantes.map((c) => c.tipo_comprobante))).sort(), [comprobantes]);
  const porTipo = useMemo(() => comprobantes.filter((c) => !tipo || c.tipo_comprobante === tipo), [comprobantes, tipo]);
  const provs = useMemo(() => {
    const m = new Map<number, string>();
    porTipo.forEach((c) => m.set(c.id_proveedor, c.razon_social));
    return Array.from(m.entries()).sort((a, b) => a[1].localeCompare(b[1]));
  }, [porTipo]);
  const visibles = useMemo(
    () =>
      porTipo
        .filter((c) => !prov || String(c.id_proveedor) === prov)
        .filter((c) => !acc || (acc === "falta" ? c.falta_accion : !c.falta_accion))
        .sort((a, b) => a.fecha_comprobante.localeCompare(b.fecha_comprobante) || a.numero_comprobante.localeCompare(b.numero_comprobante)),
    [porTipo, prov, acc]
  );

  if (!comprobantes.length) return null;
  const sinAccion = comprobantes.filter((c) => c.falta_accion).length;

  const listos = comprobantes.filter((c) => c.sin_vincular === 0).length;
  const sel = "rounded-md border border-line bg-panel px-3 py-1.5 text-sm outline-none focus:border-accent";

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Comprobantes cargados para revisar</h2>
        <div className="flex items-center gap-2">
          {listos > 0 && (
            <span className="rounded-full bg-green-500/10 px-2.5 py-0.5 text-xs font-semibold text-green-700 dark:text-green-400">
              {listos} listos para aprobar
            </span>
          )}
          <span className="text-sm text-muted">{visibles.length} de {comprobantes.length}</span>
        </div>
      </div>
      {errorAcciones && (
        <p role="alert" className="rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-400">
          {errorAcciones}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <select className={sel} value={tipo} onChange={(e) => { setTipo(e.target.value); setProv(""); }}>
          <option value="">Todos los tipos</option>
          {tipos.map((t) => <option key={t} value={t}>{t.replace(/_/g, " ")}</option>)}
        </select>
        <select className={sel} value={prov} onChange={(e) => setProv(e.target.value)}>
          <option value="">Todos los proveedores</option>
          {provs.map(([id, nombre]) => <option key={id} value={id}>{nombre}</option>)}
        </select>
        {!errorAcciones && (
          <select className={sel} value={acc} onChange={(e) => setAcc(e.target.value as "" | "falta" | "con")}>
            <option value="">Todas las acciones</option>
            <option value="falta">Sin acción asignada ({sinAccion})</option>
            <option value="con">Con acción asignada</option>
          </select>
        )}
      </div>
      {visibles.map((c) => (
        <Fila key={c.id_comprobante} c={c} onAprobado={handleAprobado} onAccion={handleAccion} />
      ))}
    </div>
  );
}
