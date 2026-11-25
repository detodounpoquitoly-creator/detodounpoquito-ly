"use client";
// Formulario único de alta de comprobantes. Lo usan Proveedores, Compras y Comprobantes recibidos.
// Pagos y Transferencias no son comprobantes de compra: restan la deuda y salen en el Haber de la cuenta corriente.
// Los ítems pueden elegir producto con el buscador (id_producto explícito) o quedar como texto y vincularse por alias.
// Cuenta corriente y stock los decide la regla del proveedor y el tipo (trigger de la base); no son tildes.
import { useEffect, useMemo, useState } from "react";
import { TIPOS_COMPROBANTE, TIPOS_PAGO as TIPOS_PAGO_LISTA, labelTipoComprobante } from "@/lib/tipos-comprobante";
import { supabaseBrowser } from "@/lib/supabase/client";
import { parsearNumero } from "@/lib/scripts/importar-lista";
import type { Paso } from "@/lib/scripts/procesar-comprobante";
import { Aviso, Modal, btn, btnPrimary, etiqueta, hoy, inputCls, money } from "@/app/panel/proveedores/ui";

const TIPOS_PAGO: string[] = [...TIPOS_PAGO_LISTA];
const MEDIOS = ["Efectivo", "Cheque", "Tarjeta de débito", "Otro"];
const nombreTipo = labelTipoComprobante;

type Prod = { id_producto: number; nombre: string; codigo_interno: string };
type Prov = { id_proveedor: number; razon_social: string; cuit: string | null };
type Linea = { uid: number; id_producto: number | null; nombre: string; texto: string; cantidad: string; precio: string; desc: string; q: string; costo: number | null; descartar: boolean };
type Resultado = { estado: string; id_comprobante: number | null; pasos: Paso[]; proveedor?: { razon_social: string; creado: boolean }; error?: string };

let uid = 0;
const nueva = (): Linea => ({ uid: ++uid, id_producto: null, nombre: "", texto: "", cantidad: "1", precio: "", desc: "0", q: "", costo: null, descartar: false });

const sb = supabaseBrowser();

export default function NuevoComprobante({ inicial, onCerrar, onListo }: {
  inicial?: { cuit: string; razon_social: string }; onCerrar: () => void; onListo: () => void;
}) {
  const [f, setF] = useState({
    idProv: "", cuit: inicial?.cuit ?? "", razon_social: inicial?.razon_social ?? "", tipo: "FACTURA_A", numero: "", fecha: hoy(),
    conIva: true, iva: "", conPerc: false, perc: "", conRet: false, retTipo: "IIBB", ret: "",
    aprobar: false, actualizarCostos: false,
    importe: "", medio: "Efectivo", referencia: "", obs: "",
  });
  const [lineas, setLineas] = useState<Linea[]>([nueva()]);
  const [tipos, setTipos] = useState<string[]>([...TIPOS_COMPROBANTE]);
  const [provs, setProvs] = useState<Prov[]>([]);
  const [prods, setProds] = useState<Prod[]>([]);
  const [enviando, setEnviando] = useState(false);
  const [res, setRes] = useState<Resultado | null>(null);
  const [subtotalManual, setSubtotalManual] = useState("");
  const [nuevoTipo, setNuevoTipo] = useState<{ nombre: string; movimiento: string } | null>(null);
  const [msgTipo, setMsgTipo] = useState("");

  const esPago = TIPOS_PAGO.includes(f.tipo);
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));
  const setL = (u: number, p: Partial<Linea>) => setLineas((ls) => ls.map((l) => (l.uid === u ? { ...l, ...p } : l)));

  useEffect(() => {
    fetch("/api/admin/tipos-comprobante").then((r) => r.json()).then((d) => {
      if (Array.isArray(d) && d.length) setTipos(Array.from(new Set([...TIPOS_COMPROBANTE, ...d.map((t: { nombre: string }) => t.nombre)])));
    }).catch(() => {});
    sb.from("proveedores").select("id_proveedor,razon_social,cuit").ilike("estado", "activo").order("razon_social")
      .then(({ data }) => setProvs((data ?? []) as Prov[]));
    sb.from("productos").select("id_producto,nombre,codigo_interno").eq("estado", "ACTIVO").order("nombre").limit(2000)
      .then(({ data }) => setProds((data ?? []) as Prod[]));
  }, []);

  const subtotalLineas = useMemo(() => Math.round(lineas.reduce((s, l) => {
    const c = parsearNumero(l.cantidad) ?? 0, p = parsearNumero(l.precio) ?? 0, d = parsearNumero(l.desc) ?? 0;
    return s + c * p * (1 - d / 100);
  }, 0) * 100) / 100, [lineas]);
  const iva = f.conIva ? parsearNumero(f.iva) ?? 0 : 0;
  const perc = f.conPerc ? parsearNumero(f.perc) ?? 0 : 0;
  const ret = f.conRet ? parsearNumero(f.ret) ?? 0 : 0;
  const importePago = parsearNumero(f.importe) ?? 0;

  // Línea válida: cantidad > 0, precio >= 0 y un producto elegido o un texto.
  const itemsValidos = lineas.filter((l) => (l.id_producto || l.texto.trim()) && (parsearNumero(l.cantidad) ?? 0) > 0 && (parsearNumero(l.precio) ?? -1) >= 0);
  const lineasIncompletas = lineas.length - itemsValidos.length;
  // Sin ítems el subtotal se carga a mano (comprobante sin detalle).
  const subtotal = itemsValidos.length > 0 ? subtotalLineas : Math.round((parsearNumero(subtotalManual) ?? 0) * 100) / 100;

  function elegirProveedor(id: string) {
    const p = provs.find((x) => String(x.id_proveedor) === id);
    set({ idProv: id, cuit: p?.cuit ?? "", razon_social: p?.razon_social ?? "" });
  }

  // Crea un tipo de comprobante desde la UI (mismo endpoint que usaban Compras y Gestión) y lo selecciona.
  async function crearTipo() {
    if (!nuevoTipo || !nuevoTipo.nombre.trim()) return setMsgTipo("Ingresá el nombre.");
    const r = await fetch("/api/admin/tipos-comprobante", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nombre: nuevoTipo.nombre, movimiento: nuevoTipo.movimiento }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return setMsgTipo(j.error ?? "No se pudo crear el tipo.");
    const nombre = String(j.nombre ?? nuevoTipo.nombre.trim().toUpperCase().replace(/\s+/g, "_"));
    setTipos((ts) => (ts.includes(nombre) ? ts : [...ts, nombre]));
    set({ tipo: nombre });
    setNuevoTipo(null); setMsgTipo("");
  }

  async function elegirProducto(u: number, p: Prod) {
    setL(u, { id_producto: p.id_producto, nombre: p.nombre, q: "", descartar: false });
    const { data } = await sb.from("precios").select("costo_unitario").eq("id_producto", p.id_producto).maybeSingle();
    const costo = data?.costo_unitario != null ? Number(data.costo_unitario) : null;
    setL(u, { costo, precio: costo ? String(costo) : "" });
  }

  // Comparación con el costo actual: "Mayor", "Menor" o "Igual" según el precio cargado.
  const comparar = (l: Linea) => {
    if (l.costo == null) return null;
    const p = parsearNumero(l.precio) ?? 0;
    return p > l.costo ? "Mayor" : p < l.costo ? "Menor" : "Igual";
  };

  async function enviar() {
    setEnviando(true); setRes(null);
    try {
      const items = itemsValidos.map((l) => {
        const cantidad = parsearNumero(l.cantidad) ?? 0, precio = parsearNumero(l.precio) ?? 0, desc = parsearNumero(l.desc) ?? 0;
        return {
          id_producto: l.id_producto, descripcion_original: (l.id_producto ? l.nombre : l.texto).trim(), codigo_proveedor: null,
          cantidad, precio_unitario: precio, descuento_pct: desc,
          importe_total: Math.round(cantidad * precio * (1 - desc / 100) * 100) / 100,
        };
      });
      const r = await fetch("/api/admin/comprobantes/manual", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(esPago
          ? { cuit: f.cuit, tipo_comprobante: f.tipo, fecha_comprobante: f.fecha, importe: importePago, medio: f.medio, referencia: f.referencia, observaciones: f.obs }
          : {
              cuit: f.cuit, razon_social: f.razon_social, tipo_comprobante: f.tipo, numero_comprobante: f.numero, fecha_comprobante: f.fecha,
              subtotal, iva, percepciones: perc, retencion: f.conRet ? { tipo: f.retTipo, importe: ret } : null, items,
              aprobar: f.aprobar, actualizar_costos: f.actualizarCostos,
              costos_descartados: lineas.filter((l) => l.descartar && l.id_producto && l.costo != null).map((l) => l.id_producto),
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
    : f.numero.trim() && (itemsValidos.length > 0 || subtotal > 0) && lineasIncompletas === 0 && (!f.conRet || ret > 0) && (!f.conIva || iva > 0) && (!f.conPerc || perc > 0));

  return (
    <Modal titulo={esPago ? `Registrar ${nombreTipo(f.tipo).toLowerCase()}` : "Cargar comprobante"}
      subtitulo={esPago ? "Resta la deuda del proveedor y figura en el Haber de su cuenta corriente." : "Si el CUIT no está cargado, el proveedor se da de alta."}
      onCerrar={onCerrar} ancho="max-w-4xl">
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <label><span className={etiqueta}>Proveedor existente</span>
            <select className={inputCls} value={f.idProv} onChange={(e) => elegirProveedor(e.target.value)}>
              <option value="">— Nuevo o por CUIT —</option>
              {provs.map((p) => <option key={p.id_proveedor} value={p.id_proveedor}>{p.razon_social}</option>)}
            </select>
          </label>
          <label><span className={etiqueta}>CUIT</span><input className={inputCls} value={f.cuit} onChange={(e) => set({ cuit: e.target.value, idProv: "" })} placeholder="30-12345678-9" /></label>
          {!esPago && <label><span className={etiqueta}>Razón social (si es nuevo)</span><input className={inputCls} value={f.razon_social} onChange={(e) => set({ razon_social: e.target.value })} /></label>}
          <label><span className={etiqueta}>Tipo</span>
            <select className={inputCls} value={f.tipo} onChange={(e) => { set({ tipo: e.target.value }); setRes(null); }}>
              <optgroup label="Comprobantes (Debe)">{tipos.filter((t) => !TIPOS_PAGO.includes(t)).map((t) => <option key={t} value={t}>{nombreTipo(t)}</option>)}</optgroup>
              <optgroup label="Pagos (Haber)">{TIPOS_PAGO.map((t) => <option key={t} value={t}>{nombreTipo(t)}</option>)}</optgroup>
            </select>
          </label>
          {!esPago && (
            <div className="sm:col-span-2">
              {nuevoTipo ? (
                <div className="grid gap-2 rounded-md border border-line bg-hover p-2 sm:grid-cols-4">
                  <input className={inputCls + " sm:col-span-2"} placeholder="Nombre del tipo (ej. REMITO_X)" value={nuevoTipo.nombre}
                    onChange={(e) => setNuevoTipo({ ...nuevoTipo, nombre: e.target.value })} />
                  <select className={inputCls} value={nuevoTipo.movimiento} onChange={(e) => setNuevoTipo({ ...nuevoTipo, movimiento: e.target.value })}>
                    <option value="debe">Suma (debe)</option><option value="haber">Resta (haber)</option><option value="neutral">Neutral</option>
                  </select>
                  <div className="flex gap-2">
                    <button className={btn + " flex-1"} onClick={crearTipo}>Crear tipo</button>
                    <button className={btn} onClick={() => { setNuevoTipo(null); setMsgTipo(""); }}>✕</button>
                  </div>
                  {msgTipo && <p className="text-xs text-muted sm:col-span-4">{msgTipo}</p>}
                </div>
              ) : (
                <button className={btn} onClick={() => setNuevoTipo({ nombre: "", movimiento: "debe" })}>+ Nuevo tipo de comprobante</button>
              )}
            </div>
          )}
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
          <div className="space-y-2">
            <span className={etiqueta}>Ítems</span>
            {lineas.map((l) => {
              const q = l.q.trim().toLowerCase();
              const sugerencias = q && !l.id_producto
                ? prods.filter((p) => p.nombre.toLowerCase().includes(q) || p.codigo_interno.toLowerCase().includes(q)).slice(0, 8)
                : [];
              return (
                <div key={l.uid} className="rounded-md border border-line p-2 space-y-2">
                  <div className="grid gap-2 sm:grid-cols-[2fr_1fr_1fr_1fr]">
                    <div className="relative">
                      {l.id_producto
                        ? <div className="flex items-center gap-2"><span className="text-sm font-medium truncate">{l.nombre}</span>
                            <button className={btn} onClick={() => setL(l.uid, { id_producto: null, nombre: "" })}>Quitar</button></div>
                        : <>
                            <input className={inputCls} value={l.q} onChange={(e) => setL(l.uid, { q: e.target.value, texto: e.target.value })}
                              placeholder="Buscar producto o escribir la descripción" />
                            {sugerencias.length > 0 && (
                              <ul className="absolute z-10 mt-1 max-h-56 w-full overflow-auto rounded-md border border-line bg-panel shadow">
                                {sugerencias.map((p) => (
                                  <li key={p.id_producto}><button type="button" className="w-full px-3 py-1.5 text-left text-sm hover:bg-hover" onClick={() => elegirProducto(l.uid, p)}>
                                    {p.nombre} <span className="text-xs text-muted">{p.codigo_interno}</span></button></li>
                                ))}
                              </ul>
                            )}
                          </>}
                    </div>
                    <input className={inputCls} inputMode="decimal" value={l.cantidad} onChange={(e) => setL(l.uid, { cantidad: e.target.value })} placeholder="Cantidad" />
                    <input className={inputCls} inputMode="decimal" value={l.precio} onChange={(e) => setL(l.uid, { precio: e.target.value })} placeholder="Precio unitario" />
                    <div className="flex gap-2">
                      <input className={inputCls} inputMode="decimal" value={l.desc} onChange={(e) => setL(l.uid, { desc: e.target.value })} placeholder="Desc. %" />
                      <button className={btn} onClick={() => setLineas((ls) => ls.length > 1 ? ls.filter((x) => x.uid !== l.uid) : ls)} aria-label="Quitar línea">✕</button>
                    </div>
                  </div>
                  {comparar(l) && (
                    <div className="flex flex-wrap items-center gap-3 text-xs">
                      <span className="text-muted">Costo actual {money(l.costo ?? 0)} → nuevo {money(parsearNumero(l.precio) ?? 0)}</span>
                      <span className={"font-semibold " + (comparar(l) === "Mayor" ? "text-orange-600" : comparar(l) === "Menor" ? "text-green-600" : "text-muted")}>{comparar(l)}</span>
                      {comparar(l) !== "Igual" && (
                        <label className="flex items-center gap-1">
                          <input type="checkbox" className="accent-accent" checked={l.descartar} onChange={(e) => setL(l.uid, { descartar: e.target.checked })} />
                          Descartar (no actualizar costo)
                        </label>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
            <button className={btn} onClick={() => setLineas((ls) => [...ls, nueva()])}>+ Agregar ítem</button>
            {lineasIncompletas > 0 && <Aviso>{lineasIncompletas} línea(s) incompleta(s): falta descripción o producto, cantidad o precio.</Aviso>}
          </div>

          <div className="grid gap-2 sm:grid-cols-3">
            {([["conIva", "iva", "IVA"], ["conPerc", "perc", "Percepción"]] as const).map(([chk, campo, label]) => (
              <div key={campo} className="rounded-md border border-line p-2">
                <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" className="accent-accent" checked={f[chk]} onChange={(e) => set({ [chk]: e.target.checked })} />{label}</label>
                {f[chk] && <input className={inputCls + " mt-2"} inputMode="decimal" value={f[campo]} onChange={(e) => set({ [campo]: e.target.value })} placeholder="Importe (obligatorio si es Sí)" aria-invalid={!(parsearNumero(f[campo]) ?? 0)} />}
                {f[chk] && !((parsearNumero(f[campo]) ?? 0) > 0) && <p className="mt-1 text-xs text-accent">Si marcás Sí, cargá el importe (mayor a 0). Si no aplica, dejalo en No.</p>}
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

          {itemsValidos.length === 0 && (
            <label className="block"><span className={etiqueta}>Subtotal (comprobante sin ítems)</span>
              <input className={inputCls} inputMode="decimal" value={subtotalManual} onChange={(e) => setSubtotalManual(e.target.value)} placeholder="0,00" /></label>
          )}
          <div className="rounded-md bg-hover p-3 text-sm space-y-0.5">
            <div className="flex justify-between"><span className="text-muted">Subtotal ({itemsValidos.length} ítems)</span><span>{money(subtotal)}</span></div>
            {f.conIva && <div className="flex justify-between"><span className="text-muted">IVA</span><span>{money(iva)}</span></div>}
            {f.conPerc && <div className="flex justify-between"><span className="text-muted">Percepción</span><span>{money(perc)}</span></div>}
            <div className="flex justify-between font-bold border-t border-line pt-1"><span>Total</span><span>{money(subtotal + iva + perc)}</span></div>
            {f.conRet && <p className="text-xs text-muted">La retención ({f.retTipo} {money(ret)}) no suma al total: queda anotada en el comprobante.</p>}
          </div>

          <div className="space-y-2 text-sm">
            <label className="flex items-start gap-2">
              <input type="checkbox" className="accent-accent mt-0.5" checked={f.aprobar} onChange={(e) => set({ aprobar: e.target.checked })} />
              <span>Aprobar y aplicar ahora. Sin tildar, queda CARGADO para revisión.</span>
            </label>
            <label className={"flex items-start gap-2 " + (f.aprobar ? "" : "opacity-50")}>
              <input type="checkbox" className="accent-accent mt-0.5" disabled={!f.aprobar} checked={f.actualizarCostos} onChange={(e) => set({ actualizarCostos: e.target.checked })} />
              <span>Actualizar costos de los productos (al aprobar).</span>
            </label>
            <p className="text-xs text-muted">La cuenta corriente y el stock los decide la regla del proveedor y el tipo de comprobante.</p>
          </div>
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
          <button onClick={enviar} disabled={!puedeEnviar} className={btnPrimary + " flex-1"}>
            {enviando ? "Cargando…" : esPago ? `Registrar ${nombreTipo(f.tipo).toLowerCase()}` : "Cargar comprobante"}
          </button>
        </div>
      </div>
    </Modal>
  );
}
