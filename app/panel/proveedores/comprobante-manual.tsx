"use client";
import { TIPOS_COMPROBANTE, TIPOS_PAGO as TIPOS_PAGO_LISTA } from "@/lib/tipos-comprobante";
// Carga manual de un comprobante: el proveedor se busca por CUIT (o se crea) y los ítems se vinculan por alias.
// Pago y Transferencia no son comprobantes de compra: restan la deuda y salen en el Haber de la cuenta corriente.
import { useMemo, useState } from "react";
import { parsearNumero } from "@/lib/scripts/importar-lista";
import type { ItemComprobante, Paso } from "@/lib/scripts/procesar-comprobante";
import { Aviso, Modal, btn, btnPrimary, etiqueta, hoy, inputCls, money } from "./ui";

const TIPOS: string[] = [...TIPOS_COMPROBANTE];
const TIPOS_PAGO: string[] = [...TIPOS_PAGO_LISTA];
const MEDIOS = ["Efectivo", "Cheque", "Tarjeta de débito", "Otro"];
const nombreTipo = (t: string) => ({ PAGO: "Pago", TRANSFERENCIA: "Transferencia" } as Record<string, string>)[t] ?? t.replace(/_/g, " ");

// Una línea por ítem: "descripción ; cantidad ; precio unitario [; descuento %] [; código]" (también con tab o |).
function leerItems(texto: string): { items: ItemComprobante[]; errores: string[] } {
  const items: ItemComprobante[] = [], errores: string[] = [];
  texto.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).forEach((l, i) => {
    const c = l.split(/\s*[;\t|]\s*/);
    const cantidad = parsearNumero(c[1]), precio = parsearNumero(c[2]), desc = parsearNumero(c[3]) ?? 0;
    if (!c[0] || cantidad === null || cantidad <= 0 || precio === null || precio < 0) { errores.push(`Línea ${i + 1}: "${l.slice(0, 40)}"`); return; }
    items.push({
      descripcion_original: c[0], cantidad, precio_unitario: precio, descuento_pct: desc,
      importe_total: Math.round(cantidad * precio * (1 - desc / 100) * 100) / 100, codigo_proveedor: c[4] || null,
    });
  });
  return { items, errores };
}

type Resultado = { estado: string; id_comprobante: number | null; pasos: Paso[]; proveedor?: { razon_social: string; creado: boolean }; error?: string };

export default function ComprobanteManual({ inicial, onCerrar, onListo }: {
  inicial?: { cuit: string; razon_social: string }; onCerrar: () => void; onListo: () => void;
}) {
  const [f, setF] = useState({
    cuit: inicial?.cuit ?? "", razon_social: inicial?.razon_social ?? "", tipo: "FACTURA_A", numero: "", fecha: hoy(),
    conIva: true, iva: "", conPerc: false, perc: "", conRet: false, retTipo: "IIBB", ret: "", items: "", aprobar: false,
    importe: "", medio: "Efectivo", referencia: "", obs: "",
  });
  const esPago = TIPOS_PAGO.includes(f.tipo);
  const [enviando, setEnviando] = useState(false);
  const [res, setRes] = useState<Resultado | null>(null);
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));

  const { items, errores } = useMemo(() => leerItems(f.items), [f.items]);
  const subtotal = Math.round(items.reduce((s, i) => s + i.importe_total, 0) * 100) / 100;
  const iva = f.conIva ? parsearNumero(f.iva) ?? 0 : 0;
  const perc = f.conPerc ? parsearNumero(f.perc) ?? 0 : 0;
  const ret = f.conRet ? parsearNumero(f.ret) ?? 0 : 0;
  const importePago = parsearNumero(f.importe) ?? 0;

  async function enviar() {
    setEnviando(true); setRes(null);
    try {
      const r = await fetch("/api/admin/comprobantes/manual", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(esPago
          ? { cuit: f.cuit, tipo_comprobante: f.tipo, fecha_comprobante: f.fecha, importe: importePago, medio: f.medio, referencia: f.referencia, observaciones: f.obs }
          : {
              cuit: f.cuit, razon_social: f.razon_social, tipo_comprobante: f.tipo, numero_comprobante: f.numero, fecha_comprobante: f.fecha,
              subtotal, iva, percepciones: perc, retencion: f.conRet ? { tipo: f.retTipo, importe: ret } : null, items, aprobar: f.aprobar,
            }),
      });
      const j: Resultado = await r.json();
      setRes(j);
      if (r.ok) onListo();
    } catch (e) {
      setRes({ estado: "error", id_comprobante: null, pasos: [], error: String(e) });
    } finally { setEnviando(false); }
  }

  const puedeEnviar = !enviando && f.cuit.trim() && (esPago
    ? importePago > 0
    : f.numero.trim() && items.length > 0 && !errores.length && (!f.conRet || ret > 0));

  return (
    <Modal titulo={esPago ? `Registrar ${nombreTipo(f.tipo).toLowerCase()}` : "Cargar comprobante manual"}
      subtitulo={esPago ? "Resta la deuda del proveedor y figura en el Haber de su cuenta corriente." : "Si el CUIT no está cargado, el proveedor se da de alta."} onCerrar={onCerrar}>
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <label><span className={etiqueta}>CUIT</span><input className={inputCls} value={f.cuit} onChange={(e) => set({ cuit: e.target.value })} placeholder="30-12345678-9" /></label>
          <label><span className={etiqueta}>Tipo</span>
            <select className={inputCls} value={f.tipo} onChange={(e) => { set({ tipo: e.target.value }); setRes(null); }}>
              <optgroup label="Comprobantes (Debe)">{TIPOS.filter((t) => !TIPOS_PAGO.includes(t)).map((t) => <option key={t} value={t}>{nombreTipo(t)}</option>)}</optgroup>
              <optgroup label="Pagos (Haber)">{TIPOS_PAGO.map((t) => <option key={t} value={t}>{nombreTipo(t)}</option>)}</optgroup>
            </select>
          </label>
          {!esPago && <label><span className={etiqueta}>Razón social (si es nuevo)</span><input className={inputCls} value={f.razon_social} onChange={(e) => set({ razon_social: e.target.value })} /></label>}
          <div className="grid grid-cols-2 gap-3">
            {esPago
              ? <label><span className={etiqueta}>Importe</span><input className={inputCls} inputMode="decimal" value={f.importe} onChange={(e) => set({ importe: e.target.value })} placeholder="0,00" /></label>
              : <label><span className={etiqueta}>Número</span><input className={inputCls} value={f.numero} onChange={(e) => set({ numero: e.target.value })} placeholder="0002-00001234" /></label>}
            <label><span className={etiqueta}>Fecha</span><input type="date" className={inputCls} value={f.fecha} onChange={(e) => set({ fecha: e.target.value })} /></label>
          </div>
          {esPago && f.tipo === "PAGO" && (
            <label><span className={etiqueta}>Medio</span>
              <select className={inputCls} value={f.medio} onChange={(e) => set({ medio: e.target.value })}>{MEDIOS.map((m) => <option key={m}>{m}</option>)}</select>
            </label>
          )}
          {esPago && <label><span className={etiqueta}>N° de operación / cheque</span><input className={inputCls} value={f.referencia} onChange={(e) => set({ referencia: e.target.value })} /></label>}
          {esPago && <label className="sm:col-span-2"><span className={etiqueta}>Observaciones</span><input className={inputCls} value={f.obs} onChange={(e) => set({ obs: e.target.value })} /></label>}
        </div>

        {!esPago && <>

        <label className="block"><span className={etiqueta}>Ítems — uno por línea: descripción ; cantidad ; precio unitario ; descuento % ; código</span>
          <textarea rows={6} className={inputCls + " font-mono text-xs"} value={f.items} onChange={(e) => set({ items: e.target.value })}
            placeholder={"Cat Chow Adulto 15kg ; 2 ; 45.000,00\nDog Pro Cachorro 15kg ; 1 ; 52.300 ; 5 ; DP15"} />
        </label>
        {errores.length > 0 && <Aviso>No se pudieron leer: {errores.join(" · ")}</Aviso>}

        <div className="grid gap-2 sm:grid-cols-3">
          {([["conIva", "iva", "IVA"], ["conPerc", "perc", "Percepción"]] as const).map(([chk, campo, label]) => (
            <div key={campo} className="rounded-md border border-line p-2">
              <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" className="accent-accent" checked={f[chk]} onChange={(e) => set({ [chk]: e.target.checked })} />{label}</label>
              {f[chk] && <input className={inputCls + " mt-2"} inputMode="decimal" value={f[campo]} onChange={(e) => set({ [campo]: e.target.value })} placeholder="Importe" />}
            </div>
          ))}
          <div className="rounded-md border border-line p-2">
            <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" className="accent-accent" checked={f.conRet} onChange={(e) => set({ conRet: e.target.checked })} />Retención</label>
            {f.conRet && (
              <div className="mt-2 grid grid-cols-2 gap-2">
                <select className={inputCls} value={f.retTipo} onChange={(e) => set({ retTipo: e.target.value })}>{["IIBB", "Ganancias", "IVA", "SUSS"].map((t) => <option key={t}>{t}</option>)}</select>
                <input className={inputCls} inputMode="decimal" value={f.ret} onChange={(e) => set({ ret: e.target.value })} placeholder="Importe" />
              </div>
            )}
          </div>
        </div>

        <div className="rounded-md bg-hover p-3 text-sm space-y-0.5">
          <div className="flex justify-between"><span className="text-muted">Subtotal ({items.length} ítems)</span><span>{money(subtotal)}</span></div>
          {f.conIva && <div className="flex justify-between"><span className="text-muted">IVA</span><span>{money(iva)}</span></div>}
          {f.conPerc && <div className="flex justify-between"><span className="text-muted">Percepción</span><span>{money(perc)}</span></div>}
          <div className="flex justify-between font-bold border-t border-line pt-1"><span>Total</span><span>{money(subtotal + iva + perc)}</span></div>
          {f.conRet && <p className="text-xs text-muted">La retención ({f.retTipo} {money(ret)}) no suma al total: queda anotada en el comprobante.</p>}
        </div>

        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="accent-accent mt-0.5" checked={f.aprobar} onChange={(e) => set({ aprobar: e.target.checked })} />
          <span>Aprobar y aplicar ahora (cuenta corriente, stock y costos). Sin tildar, queda en Revisión de comprobantes.</span>
        </label>
        </>}
        {esPago && importePago > 0 && (
          <div className="rounded-md bg-hover p-3 text-sm flex justify-between"><span className="text-muted">Haber</span><span className="font-bold text-green-600 dark:text-green-400">{money(importePago)}</span></div>
        )}

        {res && (
          <div className="space-y-1">
            <Aviso ok={!["invalido", "sin_permiso", "duplicado", "error"].includes(res.estado)}>
              {res.error ?? `Estado: ${res.estado}${res.id_comprobante ? ` · comprobante #${res.id_comprobante}` : ""}${res.proveedor ? ` · ${res.proveedor.razon_social}${res.proveedor.creado ? " (proveedor nuevo)" : ""}` : ""}`}
            </Aviso>
            <ul className="text-xs text-muted space-y-0.5">
              {res.pasos.map((p, i) => <li key={i}>{p.ok ? "✓" : p.aviso ? "!" : "✗"} {p.paso}: {p.detalle}</li>)}
            </ul>
          </div>
        )}

        <div className="flex gap-2">
          <button onClick={onCerrar} className={btn + " flex-1"}>Cancelar</button>
          <button onClick={enviar} disabled={!puedeEnviar} className={btnPrimary + " flex-1"}>{enviando ? "Cargando…" : esPago ? `Registrar ${nombreTipo(f.tipo).toLowerCase()}` : "Cargar comprobante"}</button>
        </div>
      </div>
    </Modal>
  );
}
