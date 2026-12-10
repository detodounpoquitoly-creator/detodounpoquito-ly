"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, type ReactNode } from "react";
import { Camera } from "lucide-react";
import BorrarComprobante from "@/app/panel/proveedores/borrar-comprobante";
import LectorCodigo from "@/components/panel/lector-codigo";
import { cuadreItems, descuentoGeneral, descuentoRenglones, leerImporte, totalCuadre } from "@/lib/comprobante-cuadre";
import { costoXDeRenglon, descuentoDeRenglon } from "@/lib/costo-renglon";
import { calcular } from "@/lib/calculos-costos";
import { TIPOS_COMPROBANTE, labelTipoComprobante } from "@/lib/tipos-comprobante";
import type { PreviaCostos } from "@/lib/previa-costos";

type Comp = {
  id_comprobante: number; id_proveedor: number; tipo_comprobante: string; numero_comprobante: string; fecha_comprobante: string;
  subtotal: number; total_iva: number; total_percepciones: number; total_comprobante: number; estado: string;
  nota_revision: string | null; imputa_cta_cte: boolean; imputa_stock: boolean; cta_cte_aplicada_at: string | null;
  id_archivo_drive: string | null; perc_iibb?: number | null; perc_iva?: number | null; retenciones?: number | null;
  imputa_costo?: boolean | null; fecha_registro?: string | null; fecha_modificacion?: string | null;
  usuario_modificacion?: string | null; usuario_responsable?: string | null; aprobado_por?: string | null;
  descuento?: number | null;
};
type ItemDb = {
  id_item: number; id_producto: number | null; descripcion_original: string; cantidad: number; precio_unitario: number;
  descuento_pct: number; importe_total: number; factor_unidad: number; estado_coincidencia: string;
  iva_pct?: number | null; perc_iibb?: number | null; perc_iva?: number | null;
  descuento_02_pct?: number | null; descuento_03_pct?: number | null;
};
type Fila = { id_item: number; descripcion: string; id_producto: number | null; cantidad: number; precio: number; dto: number; dto2: number; dto3: number; iva: number; importe: number; factor: number };
type CampoNum = "cantidad" | "precio" | "dto" | "dto2" | "dto3" | "iva" | "importe" | "factor";
type Proveedor = { id_proveedor: number; razon_social: string; cuit: string | null };
type Prod = { id_producto: number; nombre: string; stock_actual?: number | null; codigo_ean?: string | null; codigo_interno?: string | null };
type Costo = { id_producto: number; costo_unitario: number };
type Tildes = { ctaCte: boolean; stock: boolean; costo: boolean };
// Elección libre por comprobante (la regla del proveedor es solo la sugerencia inicial).
type AccionesCorr = { cta: string; stock: string; costo: boolean };
type Correccion = {
  actual: Tildes; propuesto: Tildes; signo: number;
  acciones: { cta: string; stock: string };
  cuenta: { antes: number; despues: number; signo: number } | null;
  stock: { id_producto: number; nombre: string; delta: number; antes: number; despues: number }[];
  costos: {
    modo: "aplicar" | "revertir" | null;
    sube: number; baja: number; igual: number; nuevo: number; total: number;
    detalle: { id_producto: number; nombre: string; antes: number; despues: number; omite?: boolean }[];
  };
  avisos: string[]; bloqueado: boolean; bloqueos: string[];
};

const money = (n: number) => new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS" }).format(Number(n) || 0);
const r2 = (n: number) => Math.round(n * 100) / 100;
const num = (v: string) => { const n = leerImporte(String(v)); return Number.isFinite(n) ? n : 0; };
// Número para textos: hasta 2 decimales, sin símbolo.
const nf = (v: number) => (Math.round((Number(v) || 0) * 100) / 100).toLocaleString("es-AR");
// La tabla usa nombres cortos (precio/dto/importe/factor); el helper de X usa los de items_compra.
const comoRenglon = (f: Fila) => ({ cantidad: f.cantidad, precio_unitario: f.precio, importe_total: f.importe, descuento_pct: f.dto, factor_unidad: f.factor });

// Campo numérico de renglón: mientras se escribe conserva el texto (para poder tipear decimales).
function NumeroInput({ valor, onValor, ...props }: { valor: number; onValor: (v: string) => void } & Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange">) {
  const [texto, setTexto] = useState<string | null>(null);
  return (
    <input {...props} inputMode="decimal" value={texto ?? String(valor)}
      onChange={(e) => { setTexto(e.target.value); onValor(e.target.value); }}
      onBlur={() => setTexto(null)} />
  );
}

// Vínculo del renglón con un producto: se busca por nombre. Vacío = sin vincular.
// El botón de cámara escanea el código de barras y vincula el producto sin teclear (tablet / all-in-one).
function ProductoInput({ id, nombre, onElegir, className, etiqueta, onEscanear }: { id: number | null; nombre: string; onElegir: (id: number | null) => void; className: string; etiqueta: string; onEscanear?: () => void }) {
  const [texto, setTexto] = useState<string | null>(null);
  return (
    <div className="flex items-center gap-1">
      <input className={`${className} min-w-0 flex-1`} list="catalogo-productos" aria-label={etiqueta} placeholder="Sin vincular: escribí para buscar"
        value={texto ?? (id ? `${nombre} #${id}` : "")}
        onChange={(e) => {
          const v = e.target.value;
          const m = v.match(/#(\d+)$/);
          if (!v.trim()) { onElegir(null); setTexto(""); } else if (m) { onElegir(Number(m[1])); setTexto(null); } else setTexto(v);
        }}
        onBlur={() => setTexto(null)} />
      {onEscanear && (
        <button type="button" onClick={onEscanear} aria-label="Escanear el código de barras con la cámara"
          title="Escanear el código de barras y vincular el producto"
          className="grid size-11 shrink-0 place-items-center rounded-lg border border-line bg-panel hover:bg-hover touch-manipulation">
          <Camera size={20} />
        </button>
      )}
    </div>
  );
}

export default function ComprobanteUnificado({ comp, items, proveedor, cuit, proveedores, productos, catalogo, costos, imagenUrl, saldoProveedor = null, volverHref = "/panel/ingreso/revision", aviso }: {
  comp: Comp; items: ItemDb[]; proveedor: string; cuit: string | null; proveedores: Proveedor[]; productos: Prod[]; catalogo: Prod[]; costos: Costo[]; imagenUrl: string | null;
  // Saldo del proveedor (cuentas_proveedor.saldo_deuda) para la línea «saldo actual ± total = saldo nuevo».
  saldoProveedor?: number | null;
  // A dónde vuelve "←" y el borrado. En la pantalla de tres paneles apunta a la lista de comprobantes.
  volverHref?: string;
  // Mensaje inicial (por ejemplo, cuando el lector no pudo leer el documento y hay que completar a mano).
  aviso?: string;
}) {
  const aprobado = comp.estado === "APROBADO";
  // Aprobado o ya en la cuenta corriente: se guarda en una sola transacción que ajusta deuda y stock.
  const conEfectos = aprobado || !!comp.cta_cte_aplicada_at;
  const [idProveedor, setIdProveedor] = useState(comp.id_proveedor);
  const [tipo, setTipo] = useState(comp.tipo_comprobante);
  const [numero, setNumero] = useState(comp.numero_comprobante);
  // Estado editable solo entre BORRADOR / CARGADO / REVISAR: APROBADO se consigue con el botón Aprobar.
  const [estado, setEstado] = useState(comp.estado);
  const [fecha, setFecha] = useState(comp.fecha_comprobante);
  const [subtotal, setSubtotal] = useState(String(comp.subtotal));
  const [iva, setIva] = useState(String(comp.total_iva));
  // Cargas viejas: las percepciones están sólo en total_percepciones.
  const [percIibbInicial] = useState(() => String(!Number(comp.perc_iibb) && !Number(comp.perc_iva) ? comp.total_percepciones ?? 0 : comp.perc_iibb ?? 0));
  const [percIibb, setPercIibb] = useState(percIibbInicial);
  const [percIva, setPercIva] = useState(String(comp.perc_iva ?? 0));
  // Descuento escrito a mano. Vacío = se muestra la suma de los descuentos de los renglones.
  const [descuento, setDescuento] = useState(comp.descuento != null ? String(comp.descuento) : "");
  // Retención de cabecera: columna existente `retenciones` (importe en pesos, no suma al total). Sí = importe > 0; con Sí el importe es obligatorio.
  const [retencion, setRetencion] = useState(String(comp.retenciones ?? 0));
  const [siRet, setSiRet] = useState(Number(comp.retenciones ?? 0) > 0);
  const retSinImporte = siRet && !(num(retencion) > 0);
  const [total, setTotal] = useState(String(comp.total_comprobante));
  const [nota, setNota] = useState(comp.nota_revision ?? "");
  const [ctaCte, setCtaCte] = useState(!!comp.imputa_cta_cte);
  const [stock, setStock] = useState(!!comp.imputa_stock);
  const [costo, setCosto] = useState(!!comp.imputa_costo);
  const [percFila, setPercFila] = useState<Record<number, { iibb: number; iva: number }>>({});
  // Bandera Sí/No de cada percepción por renglón. Sin entrada = derivado (Sí si el importe es > 0). Con Sí el importe es obligatorio (> 0).
  const [siPerc, setSiPerc] = useState<Record<string, boolean>>({});
  const [filas, setFilas] = useState<Fila[]>(items.map((i) => ({
    id_item: i.id_item, descripcion: i.descripcion_original, id_producto: i.id_producto,
    cantidad: Number(i.cantidad), precio: Number(i.precio_unitario), dto: Number(i.descuento_pct),
    dto2: Number(i.descuento_02_pct ?? 0), dto3: Number(i.descuento_03_pct ?? 0),
    iva: Number(i.iva_pct ?? 21), importe: Number(i.importe_total), factor: Number(i.factor_unidad) || 1,
  })));
  const original = useMemo(() => new Map(items.map((i) => [i.id_item, i])), [items]);
  const [msg, setMsg] = useState(aviso ?? "");
  const [idCompara, setIdCompara] = useState<number | null>(null);
  const [aplicando, setAplicando] = useState<number | null>(null);
  const router = useRouter();
  const [busy, setBusy] = useState<"" | "guardar" | "aprobar">("");
  // Costos que cambiarían: con datos, está abierto el diálogo del paso 2.
  const [previa, setPrevia] = useState<(PreviaCostos & { aplica: boolean }) | null>(null);
  // Renglón que se está escaneando con la cámara (null = cartel cerrado).
  const [escaner, setEscaner] = useState<number | null>(null);
  // «Corregir efectos» de un comprobante aprobado: previa (no escribe) + tildes + motivo obligatorio.
  const [corr, setCorr] = useState<Correccion | null>(null);
  const [corrAcciones, setCorrAcciones] = useState<AccionesCorr>({ cta: "sin_accion", stock: "sin_accion", costo: false });
  const [corrBusy, setCorrBusy] = useState(false);
  const [corrMsg, setCorrMsg] = useState("");
  const [motivo, setMotivo] = useState("");

  const nombreProd = useMemo(() => new Map([...catalogo, ...productos].map((p) => [p.id_producto, p.nombre])), [catalogo, productos]);
  const costoProd = useMemo(() => new Map(costos.map((c) => [c.id_producto, Number(c.costo_unitario)])), [costos]);
  const stockProd = useMemo(
    () => new Map(productos.filter((p) => p.stock_actual != null).map((p) => [p.id_producto, Number(p.stock_actual)])),
    [productos],
  );
  // Códigos del catálogo para vincular un renglón escaneando el código de barras.
  const porCodigo = useMemo(() => {
    const m = new Map<string, Prod>();
    for (const p of catalogo) {
      const ean = (p.codigo_ean ?? "").trim();
      const interno = (p.codigo_interno ?? "").trim();
      if (ean) m.set(ean, p);
      if (interno) m.set(interno, p);
    }
    return m;
  }, [catalogo]);

  const dtoRenglones = descuentoRenglones(filas.map((f) => ({ cantidad: f.cantidad, precio_unitario: f.precio, descuento_pct: f.dto })));
  const dtoEscrito = descuento.trim() === "" ? null : num(descuento);
  const dtoGeneral = descuentoGeneral(dtoEscrito, dtoRenglones);
  // Misma salida en servidor (UTC) y navegador: si trae zona horaria se muestra en hora de Argentina;
  // si no (fecha_registro es timestamp sin zona) se muestra tal cual está guardada.
  const fh = (v?: string | null) => {
    if (!v) return "—";
    const conZona = /(z|[+-]\d\d(:?\d\d)?)$/i.test(v);
    const d = new Date(conZona ? v : `${v.replace(" ", "T")}Z`);
    if (isNaN(d.getTime())) return v;
    return d.toLocaleString("es-AR", { timeZone: conZona ? "America/Argentina/Buenos_Aires" : "UTC", hourCycle: "h23" });
  };
  const sumaItems = r2(filas.reduce((a, f) => a + f.importe, 0));
  const subtotalN = num(subtotal), ivaN = num(iva), percIibbN = num(percIibb), percIvaN = num(percIva), totalN = num(total);
  const percTotal = r2(percIibbN + percIvaN);
  const totalCalc = totalCuadre({ subtotal: subtotalN, descuentoGeneral: dtoGeneral, iva: ivaN, percepciones: percTotal });
  // Sin renglones cargados no hay suma que comparar: solo se exige que subtotal + IVA + percepciones = total.
  // Las bonificaciones (Dto ≥ 90%) pueden venir dentro o fuera del subtotal del papel: se aceptan las dos.
  const cuadre = cuadreItems(filas.map((f) => ({ importe: f.importe, dto: f.dto })), subtotalN);
  const okItems = filas.length === 0 || cuadre.ok;
  const okTotal = Math.abs(totalCalc - totalN) <= 1;
  const esBorrador = estado === "BORRADOR";
  // El número es el del comprobante (en una transferencia, el de operación): un ID del sistema no cuenta.
  const faltaNumero = numero.trim().length === 0 || /^(BORRADOR|TRANSF)-/.test(numero.trim());
  // El total sólo se exige si va a la cuenta corriente: los que sólo mueven stock no traen precios.
  const faltaTotal = ctaCte && !(totalN > 0);
  // Ly: una transferencia (pago de Mercado Pago) no tiene renglones ni IVA: el importe ES el total.
  // El OCR la rotuló FACTURA_A; al corregir el tipo a TRANSFERENCIA se aprueba sin cuadre de ítems.
  const esTransferencia = /transferencia/i.test(tipo);
  const exigeCuadre = ctaCte && !esTransferencia;
  const soloStock = stock && !ctaCte && !esTransferencia;

  function setDato(id: number, datos: Partial<Pick<Fila, "descripcion" | "id_producto">>) {
    setFilas((xs) => xs.map((f) => (f.id_item === id ? { ...f, ...datos } : f)));
  }

  // Cámara del renglón: el código leído (EAN o interno) se busca en el catálogo y se vincula.
  function vincularPorCodigo(idItem: number, codigo: string) {
    const c = codigo.trim();
    const p = porCodigo.get(c);
    setEscaner(null);
    if (!p) {
      setMsg(`No encontré un producto con el código ${c}. Buscalo por nombre.`);
      return;
    }
    setDato(idItem, { id_producto: p.id_producto });
    setMsg(`Renglón vinculado: ${p.nombre} (código ${c}).`);
  }

  function setFila(id: number, campo: CampoNum, valor: string) {
    setFilas((xs) => xs.map((f) => {
      if (f.id_item !== id) return f;
      const n = campo === "iva" ? Math.min(100, Math.max(0, num(valor))) : Math.max(0, num(valor));
      const nueva = { ...f, [campo]: n } as Fila;
      // Ly: el importe del papel puede venir bruto o neto según el proveedor, así que al editar
      // sólo la CANTIDAD lo escala (con el unitario real del renglón). Precio y Dto no lo tocan:
      // el importe se corrige a mano si hace falta y el cuadre no se rompe.
      if (campo === "cantidad" && n !== f.cantidad) {
        const unitario = f.cantidad > 0 ? f.importe / f.cantidad : f.precio;
        nueva.importe = r2(n * unitario);
      }
      return nueva;
    }));
  }

  // Percepciones por renglón: prorrateo por importe, el último absorbe el redondeo.
  // Si Ly editó P.IIBB o P.IVA en una fila, se respeta ese valor (los totales se recalculan al editar).
  function percPorFila(): { id_item: number; iibb: number; iva: number }[] {
    const base = sumaItems || 1;
    let acumIibb = 0, acumIva = 0;
    return filas.map((f, idx) => {
      const ultimo = idx === filas.length - 1;
      const iibb = ultimo ? r2(percIibbN - acumIibb) : r2(percIibbN * (f.importe / base));
      const piv = ultimo ? r2(percIvaN - acumIva) : r2(percIvaN * (f.importe / base));
      acumIibb = r2(acumIibb + iibb); acumIva = r2(acumIva + piv);
      // Con efectos aplicados no se re-prorratea lo guardado salvo que cambie el total de la cabecera.
      const guardado = conEfectos ? original.get(f.id_item) : undefined;
      return {
        id_item: f.id_item,
        iibb: percFila[f.id_item]?.iibb ?? (guardado && percIibb === percIibbInicial ? Number(guardado.perc_iibb ?? 0) : iibb),
        iva: percFila[f.id_item]?.iva ?? (guardado && percIva === String(comp.perc_iva ?? 0) ? Number(guardado.perc_iva ?? 0) : piv),
      };
    });
  }
  const perc = percPorFila();
  const percSiSinImporte = filas.some((f, idx) => ((siPerc[`${f.id_item}:iibb`] ?? false) && !((perc[idx]?.iibb ?? 0) > 0)) || ((siPerc[`${f.id_item}:iva`] ?? false) && !((perc[idx]?.iva ?? 0) > 0)));

  // Ly: P.IIBB y P.IVA se editan por renglón igual que Dto % e IVA %; el total de la cabecera sigue
  // la suma de los renglones para que el cuadre no se rompa.
  function setPerc(id_item: number, campo: "iibb" | "iva", valor: string) {
    const v = Math.max(0, num(valor));
    const actual = perc.find((p) => p.id_item === id_item) ?? { id_item, iibb: 0, iva: 0 };
    const next = { ...percFila, [id_item]: { iibb: actual.iibb, iva: actual.iva, [campo]: v } };
    setPercFila(next);
    const total = (c: "iibb" | "iva") => r2(filas.reduce((a, f) => a + (next[f.id_item]?.[c] ?? perc.find((p) => p.id_item === f.id_item)?.[c] ?? 0), 0));
    setPercIibb(String(total("iibb")));
    setPercIva(String(total("iva")));
  }

  // Aplica el costo del renglón (el que muestra la columna "Costo comp.") al producto, con su historial.
  async function aplicarCosto(idItem: number, costo: number) {
    if (!(costo > 0)) return; // un importe en 0 nunca pisa un costo
    // Alerta de sobrescritura: reemplaza el costo vigente del producto. Solo a futuro; no toca comprobantes ni historial anteriores.
    const it = filas.find((x) => x.id_item === idItem);
    const prodNombre = it?.id_producto ? nombreProd.get(it.id_producto) ?? "el producto" : "el producto";
    const act = it?.id_producto ? costoProd.get(it.id_producto) : undefined;
    if (!window.confirm(`Vas a REEMPLAZAR el costo base (limpio, sin descuento ni IVA) de ${prodNombre}: ${act != null ? money(act) : "sin costo"} → ${money(costo)}.\n\n¿Es a propósito o fue sin querer? Solo a futuro: no modifica comprobantes ni historial anteriores.`)) return;
    setAplicando(idItem); setMsg("");
    const res = await fetch(`/api/admin/comprobantes/${comp.id_comprobante}/costos`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id_item: idItem }),
    });
    const data = await res.json().catch(() => ({}));
    setAplicando(null);
    if (!res.ok) { setMsg(data.error ?? "No se pudo actualizar el costo"); return; }
    setMsg(`Costo actualizado: ${money(costo)}`);
    router.refresh();
  }

  // Corregir efectos (solo APROBADO): la previa NO escribe; el motivo queda en la auditoría.
  const urlCorreccion = `/api/admin/comprobantes/${comp.id_comprobante}/corregir-efectos`;
  async function pedirCorreccion(acciones?: AccionesCorr) {
    setCorrBusy(true); setCorrMsg("");
    const res = await fetch(urlCorreccion, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(acciones
        ? { ctaAccion: acciones.cta, stockAccion: acciones.stock, costo: acciones.costo, solo_previa: true }
        : { solo_previa: true }),
    });
    const data = await res.json().catch(() => ({}));
    setCorrBusy(false);
    if (!res.ok) { setCorrMsg(data.error ?? "No se pudo preparar la corrección"); setMsg(data.error ?? "No se pudo preparar la corrección"); return; }
    const d = data as Correccion;
    setCorr(d);
    setCorrAcciones({ cta: d.acciones?.cta ?? "sin_accion", stock: d.acciones?.stock ?? "sin_accion", costo: acciones?.costo ?? d.actual.costo });
  }

  async function abrirCorreccion() {
    setMotivo(""); setCorrMsg("");
    await pedirCorreccion();
  }

  async function cambiarAccion(campo: "cta" | "stock", valor: string) {
    const a = { ...corrAcciones, [campo]: valor };
    setCorrAcciones(a);
    await pedirCorreccion(a);
  }

  async function cambiarCosto() {
    const a = { ...corrAcciones, costo: !corrAcciones.costo };
    setCorrAcciones(a);
    await pedirCorreccion(a);
  }

  async function corregirEfectos() {
    if (motivo.trim().length < 3) { setCorrMsg("Escribí el motivo de la corrección (queda en la auditoría)."); return; }
    setCorrBusy(true); setCorrMsg("");
    const res = await fetch(urlCorreccion, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ctaAccion: corrAcciones.cta, stockAccion: corrAcciones.stock, costo: corrAcciones.costo, motivo: motivo.trim() }),
    });
    const data = await res.json().catch(() => ({}));
    setCorrBusy(false);
    if (!res.ok) { setCorrMsg(data.error ?? "No se pudieron corregir los efectos"); return; }
    setCorr(null); setMotivo("");
    setMsg(`Efectos corregidos. ${((data.pasos ?? []) as string[]).join(" · ")}`);
    router.refresh();
  }

  async function guardar(): Promise<boolean> {
    // Un importe mal escrito no puede guardarse como 0.
    const textos: [string, string][] = [["Subtotal", subtotal], ["Descuento", descuento], ["IVA", iva], ["Perc. IIBB", percIibb], ["Perc. IVA", percIva], ["Retención", retencion], ["Total", total]];
    const malos = textos.filter(([, v]) => v.trim() !== "" && !Number.isFinite(leerImporte(v))).map(([k]) => k);
    if (malos.length) { setMsg(`Revisá estos importes, no son un número: ${malos.join(", ")}.`); return false; }
    if (conEfectos) {
      const avisos: string[] = [];
      if (totalN !== Number(comp.total_comprobante) || idProveedor !== comp.id_proveedor || tipo !== comp.tipo_comprobante || numero !== comp.numero_comprobante) {
        avisos.push(comp.cta_cte_aplicada_at ? "Cambiaste total, proveedor, tipo o número: se ajustan la deuda y su movimiento en la cuenta corriente." : "Cambiaste total, proveedor, tipo o número (no está en la cuenta corriente: la deuda no cambia).");
      }
      if (filas.some((f) => { const o = original.get(f.id_item)!; return f.cantidad !== Number(o.cantidad) || f.factor !== (Number(o.factor_unidad) || 1); })) {
        avisos.push("Cambiaste cantidades: si ese renglón ya ingresó stock, se ajusta la diferencia.");
      }
      if (exigeCuadre && (!okItems || !okTotal)) avisos.push("Atención: los importes NO CUADRAN.");
      if (!window.confirm(`Este comprobante ya está ${aprobado ? "APROBADO" : "en la cuenta corriente"}. ¿Guardar los cambios?\n\n${avisos.join("\n")}${avisos.length ? "\n\n" : ""}Los costos de los productos no cambian solos.`)) return false;
    }
    setBusy("guardar"); setMsg("");
    const res = await fetch(`/api/admin/comprobantes/${comp.id_comprobante}/editar`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tipo_comprobante: tipo, numero_comprobante: numero,
        fecha_comprobante: fecha, id_proveedor: idProveedor, subtotal: subtotalN,
        // Estado: solo si cambió y es uno de los editables (APROBADO va por el botón Aprobar).
        ...(estado !== comp.estado ? { estado } : {}),
        // Sin columna en la base y sin nada escrito no se manda.
        ...(comp.descuento !== undefined || dtoEscrito !== null ? { descuento: dtoEscrito } : {}), total_iva: ivaN, perc_iibb: percIibbN, perc_iva: percIvaN, retenciones: siRet ? num(retencion) : 0,
        total_comprobante: totalN, nota_revision: nota, imputa_costo: costo, imputa_cta_cte: ctaCte, imputa_stock: stock,
        items: filas.map((f, idx) => ({
          id_item: f.id_item, cantidad: f.cantidad, precio_unitario: f.precio, descuento_pct: f.dto,
          descuento_02_pct: f.dto2, descuento_03_pct: f.dto3,
          importe_total: f.importe, iva_pct: f.iva, perc_iibb: perc[idx].iibb, perc_iva: perc[idx].iva,
          // Estos tres sólo viajan si se cambiaron.
          ...(f.descripcion !== original.get(f.id_item)!.descripcion_original ? { descripcion_original: f.descripcion } : {}),
          ...(f.factor !== (Number(original.get(f.id_item)!.factor_unidad) || 1) ? { factor_unidad: f.factor } : {}),
          ...(f.id_producto !== original.get(f.id_item)!.id_producto ? { id_producto: f.id_producto } : {}),
        })),
      }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy("");
    if (!res.ok && res.status !== 207) { setMsg(data.error ?? `No se pudo guardar (HTTP ${res.status})`); return false; }
    if (res.status === 207) { setMsg(`Guardado con avisos: ${(data.errores ?? []).join("; ")}`); return true; }
    setMsg(conEfectos
      ? `Cambios guardados.${(data.deuda ?? []).length ? ` Deuda ajustada: ${(data.deuda as { cambio: number }[]).map((d) => `${d.cambio >= 0 ? "+" : ""}${money(d.cambio)}`).join(" / ")}.` : ""}${(data.stock ?? []).length ? ` Stock ajustado en ${data.stock.length} renglón(es).` : ""}`
      : "Cambios guardados.");
    router.refresh();
    return true;
  }

  // Paso 1: confirmar los datos (requeridos). No aplica ningún efecto.
  async function confirmarDatos() {
    if (faltaNumero) { setMsg(esTransferencia ? "Falta el número de operación de la transferencia: no se puede avanzar." : "Falta el número del comprobante: no se puede avanzar."); return; }
    if (faltaTotal) { setMsg("Falta el total: no se puede avanzar."); return; }
    const ok = await guardar();
    if (!ok) return;
    setBusy("aprobar"); setMsg("");
    const res = await fetch(`/api/admin/comprobantes/${comp.id_comprobante}/aprobar`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ paso: 1 }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy("");
    if (!res.ok) { setMsg(data.error ?? "No se pudo confirmar los datos"); return; }
    setMsg("Datos confirmados (paso 1). Ahora podés aplicar los efectos (paso 2).");
    router.refresh();
  }

  // Aprobar único (/aprobar → aprobar_comprobante): los efectos salen de la regla del proveedor + tipo,
  // pero se mandan los que están tildados en pantalla (se pueden cambiar a mano por comprobante).
  const pedirPaso2 = (extra: { previa_costos?: boolean }) =>
    fetch(`/api/admin/comprobantes/${comp.id_comprobante}/aprobar`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ aprobar: true, nota, efectos: { ctaCte, stock, costo }, ...extra }),
    });

  // Paso 2: Aprobar = SÍ (cuenta, stock y costo según la regla) sobre un comprobante ya confirmado.
  async function aplicarEfectos() {
    if (faltaNumero) { setMsg("Falta el número del comprobante: no se puede avanzar."); return; }
    if (faltaTotal) { setMsg("Falta el total: sin total no se imputa a la cuenta corriente."); return; }
    if (retSinImporte) { setMsg("La retención está en Sí sin importe: cargá el importe (mayor a 0) o dejala en No."); return; }
    if (percSiSinImporte) { setMsg("Hay percepciones marcadas en Sí sin importe: cargá el importe (mayor a 0) o dejalas en No."); return; }
    if (exigeCuadre && !okTotal) { setMsg("Subtotal − descuento general + IVA + percepciones no es igual al total: revisá los importes."); return; }
    if (soloStock) {
      const activos = filas.filter((f) => !["DESCARTADO", "IGNORAR"].includes(original.get(f.id_item)?.estado_coincidencia ?? ""));
      if (!activos.length || activos.some((f) => !f.id_producto)) { setMsg("Para sumar stock, el comprobante tiene que tener renglones y todos vinculados a un producto."); return; }
    }
    const ok = await guardar();
    if (!ok) return;
    // La regla no aplica costo: no se pregunta nada.
    if (!costo || esTransferencia) { await enviarEfectos(); return; }
    // La vista previa la arma el servidor con lo recién guardado; no aplica nada.
    setBusy("aprobar"); setMsg("");
    const res = await pedirPaso2({ previa_costos: true });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.previa) { setBusy(""); setMsg(data.error ?? "No se pudo revisar los costos: no se aplicó ningún efecto."); return; }
    const p = data.previa as PreviaCostos & { aplica: boolean };
    if (p.total === 0 || !p.aplica) { await enviarEfectos("No hay costos para aplicar (renglones sin precio, regla sin costo o comprobante que no actualiza costos)."); return; }
    setPrevia(p);
  }

  async function enviarEfectos(aviso = "") {
    setPrevia(null); setBusy("aprobar"); setMsg("");
    const res = await pedirPaso2({});
    const data = await res.json().catch(() => ({}));
    setBusy("");
    if (!res.ok) { setMsg(data.error ?? "No se pudieron aplicar los efectos"); return; }
    setMsg(`Efectos aplicados (paso 2). ${aviso ? `${aviso} ` : ""}` + ((data.pasos ?? []) as { detalle: string }[]).map((p) => p.detalle).join(" · "));
    router.refresh();
  }

  function cancelarEfectos() {
    setPrevia(null); setBusy("");
    setMsg("Cancelado: no se aplicó ningún efecto (los cambios editados quedaron guardados).");
  }

  const input = "w-full rounded-lg border border-line bg-panel px-2 py-1.5 text-sm";
  const numInput = "rounded-lg border border-line bg-panel px-2 py-1.5 text-right text-sm tabular-nums";

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <Link href={volverHref} className="text-sm underline">← Comprobantes</Link>
        <Link href="/panel/vistas/ingresos" className="text-sm underline">Ver renglones en Ingresos →</Link>
        <h1 className="text-xl font-bold">{tipo} {numero}</h1>
        <span className="rounded bg-hover px-2 py-0.5 text-xs font-semibold">{comp.estado}</span>
        {comp.cta_cte_aplicada_at && <span className="rounded bg-hover px-2 py-0.5 text-xs">cuenta corriente aplicada</span>}
        {comp.id_archivo_drive && <span className="text-xs text-muted">imagen: {comp.id_archivo_drive}</span>}
        <span className="ml-auto">
          <BorrarComprobante id={comp.id_comprobante} onListo={() => { router.push(volverHref); router.refresh(); }} />
        </span>
      </div>

      {conEfectos && (
        <p className="rounded-lg border border-line bg-hover px-3 py-2 text-sm">
          Podés editarlo igual. Al guardar, si cambia el total, proveedor, tipo o número se ajusta la deuda; si cambia una cantidad que ya ingresó stock, se ajusta la diferencia.
          {aprobado
            ? "Los efectos ya aplicados (cuenta, stock y costo) se cambian con el botón «Corregir efectos» de la barra de abajo: la vista previa muestra qué cambia y el motivo queda en la auditoría."
            : "Los efectos (cuenta, stock y costo) arrancan con la regla del proveedor y se pueden cambiar acá abajo, antes de aplicar."}
          Los costos de los productos no se modifican solos.
        </p>
      )}

      {esBorrador && (
        <p className="rounded-lg border border-line bg-hover px-3 py-2 text-sm">
          Borrador: {faltaNumero || faltaTotal
            ? `completá ${[faltaNumero && "el número", faltaTotal && "el total"].filter(Boolean).join(" y ")}`
            : "confirmá los datos y aplicá los efectos"}.
          {filas.length === 0 ? " Después agregá los renglones." : ""}
          {soloStock ? " No imputa a cuenta corriente: no hace falta el total." : ""}
        </p>
      )}

      {/* Encabezado: todo editable salvo Id, Modificación y Usuario (auditoría). Arranca por el proveedor.
          En el panel angosto van 3 columnas (@md, ~150 px cada campo); en pantalla ancha, 4.
          El Total tiene su propia línea al final, grande, porque es el número que más se mira. */}
      <div className="@container">
        <div className="grid gap-x-3 gap-y-2 rounded-xl border border-line bg-panel p-3 @md:grid-cols-3 @4xl:grid-cols-4">
          <label className="min-w-0 text-xs text-muted @md:col-span-2">Proveedor *<select className={input} value={idProveedor} onChange={(e) => setIdProveedor(Number(e.target.value))}>{proveedores.some((p) => p.id_proveedor === comp.id_proveedor) ? null : <option value={comp.id_proveedor}>{proveedor}</option>}{proveedores.map((p) => <option key={p.id_proveedor} value={p.id_proveedor}>{p.razon_social}</option>)}</select></label>
          <label className="min-w-0 text-xs text-muted">Cuit<input className={input} value={(idProveedor === comp.id_proveedor ? cuit : proveedores.find((p) => p.id_proveedor === idProveedor)?.cuit) ?? "—"} readOnly title="Sale del proveedor elegido" /></label>
          <label className="min-w-0 text-xs text-muted">Tipo *
            <select className={input} value={tipo} onChange={(e) => setTipo(e.target.value)} title="Tipo de comprobante del catálogo">
              {/* Un tipo viejo o escrito a mano que no está en el catálogo se conserva como opción. */}
              {(TIPOS_COMPROBANTE as readonly string[]).includes(tipo) ? null : <option value={tipo}>{tipo}</option>}
              {TIPOS_COMPROBANTE.map((t) => <option key={t} value={t}>{labelTipoComprobante(t)}</option>)}
            </select>
          </label>
          <label className="min-w-0 text-xs text-muted">Numero *<input className={input} value={numero} onChange={(e) => setNumero(e.target.value)} /></label>
          <label className="min-w-0 text-xs text-muted">Fecha Comprobante *<input className={input} type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} /></label>
          <label className="min-w-0 text-xs text-muted">Estado *
            <select className={input} value={estado} onChange={(e) => setEstado(e.target.value)} disabled={conEfectos}
              title={conEfectos ? "Aprobado: el estado ya no cambia" : "BORRADOR, CARGADO o REVISAR. APROBADO se consigue con el botón Aprobar."}>
              {!["BORRADOR", "CARGADO", "REVISAR"].includes(estado) && <option value={estado}>{estado}</option>}
              <option value="BORRADOR">BORRADOR</option>
              <option value="CARGADO">CARGADO</option>
              <option value="REVISAR">REVISAR</option>
            </select>
          </label>
          <label className="min-w-0 text-xs text-muted">Nota<input className={input} value={nota} onChange={(e) => setNota(e.target.value)} /></label>
          <label className="min-w-0 text-xs text-muted">Fecha de registro<input className={input} value={fh(comp.fecha_registro)} readOnly /></label>
          <label className="min-w-0 text-xs text-muted">Subtotal<input className={`${numInput} w-full`} value={subtotal} onChange={(e) => setSubtotal(e.target.value)} inputMode="decimal" /></label>
          <label className="min-w-0 text-xs text-muted">Descuento
            <input className={`${numInput} w-full`} value={descuento} onChange={(e) => setDescuento(e.target.value)} inputMode="decimal" placeholder={money(dtoRenglones)}
              title={dtoEscrito === null ? "Vacío: el descuento es la suma de los descuentos de los renglones." : `Escrito ${money(dtoEscrito)} − renglones ${money(dtoRenglones)} = descuento general ${money(dtoGeneral)}`} />
            <span className="mt-0.5 block truncate text-[10px]" title={dtoEscrito === null ? `Vacío: suma de renglones ${money(dtoRenglones)}` : `Escrito ${money(dtoEscrito)} − renglones ${money(dtoRenglones)} = general ${money(dtoGeneral)}`}>
              {dtoEscrito === null ? `Vacío = renglones ${money(dtoRenglones)}` : `General ${money(dtoGeneral)}`}
            </span>
          </label>
          <label className="min-w-0 text-xs text-muted">IVA<input className={`${numInput} w-full`} value={iva} onChange={(e) => setIva(e.target.value)} inputMode="decimal" /></label>
          <label className="min-w-0 text-xs text-muted">Perc. IIBB<input className={`${numInput} w-full`} value={percIibb} onChange={(e) => setPercIibb(e.target.value)} inputMode="decimal" /></label>
          <label className="min-w-0 text-xs text-muted">Perc. IVA<input className={`${numInput} w-full`} value={percIva} onChange={(e) => setPercIva(e.target.value)} inputMode="decimal" /></label>
          <div className="min-w-0 text-xs text-muted">
            <label className="flex items-center gap-1.5"><input type="checkbox" checked={siRet} onChange={(e) => { setSiRet(e.target.checked); if (!e.target.checked) setRetencion("0"); }} />Retención (Sí/No)</label>
            {siRet && <input className={`${numInput} mt-1 w-full`} value={retencion} onChange={(e) => setRetencion(e.target.value)} inputMode="decimal" aria-invalid={retSinImporte} placeholder="Importe (obligatorio si es Sí)" title="La retención no suma al total del comprobante" />}
            {retSinImporte && <p className="mt-1 text-xs text-accent">Si marcás Sí, cargá el importe (mayor a 0).</p>}
          </div>
          <label className="min-w-0 text-xs font-semibold text-fg @md:col-span-3 @4xl:col-span-4">Total{ctaCte ? " *" : ""}
            <input className={`${numInput} w-full bg-hover text-base font-semibold`} value={total} onChange={(e) => setTotal(e.target.value)} inputMode="decimal" />
          </label>
        </div>
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 rounded-xl border border-line bg-hover px-3 py-2 text-xs text-muted">
          <span>Id comprobante: <b className="font-semibold">{comp.id_comprobante}</b></span>
          <span>Modificación: <b className="font-semibold">{fh(comp.fecha_modificacion)}</b></span>
          <span>Usuario: <b className="font-semibold">{comp.usuario_modificacion ?? comp.aprobado_por ?? comp.usuario_responsable ?? "—"}</b></span>
          <span className="ml-auto">Solo lectura (auditoría)</span>
        </div>
      </div>

      {imagenUrl && (
        <div className="rounded-xl border border-line bg-panel p-3">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Documento</p>
          {imagenUrl.includes(".pdf") ? (
            <iframe src={imagenUrl} className="h-[520px] w-full rounded border border-line" />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={imagenUrl} alt="Comprobante" className="mx-auto max-h-[420px] rounded" />
          )}
          <a href={imagenUrl} target="_blank" rel="noopener noreferrer" className="mt-2 inline-block text-sm underline">Abrir original</a>
        </div>
      )}

      <datalist id="catalogo-productos">
        {catalogo.map((p) => <option key={p.id_producto} value={`${p.nombre} #${p.id_producto}`} />)}
      </datalist>

      <div className="hidden overflow-x-auto rounded-xl border border-line md:block">
        <table className="w-full text-sm">
          <thead className="bg-hover">
            <tr className="text-left">
              <th className="p-2">Producto / descripción</th>
              <th className="p-2 text-right">Stock</th>
              <th className="p-2 text-right">Cant.</th>
              <th className="p-2 text-right" title="Unidades de stock por cada unidad facturada">Factor</th>
              <th className="p-2 text-right">Precio</th>
              <th className="p-2 text-right">Dto %</th>
              <th className="p-2 text-right" title="Segundo descuento: se resta del costo base, igual que D-01">Dto2 %</th>
              <th className="p-2 text-right" title="Tercer descuento (promo ocasional): se aplica sobre el costo ya descontado">Dto3 %</th>
              <th className="p-2 text-right">IVA %</th>
              <th className="p-2 text-right">Importe</th>
              <th className="p-2 text-right">IVA $</th>
              <th className="p-2 text-right">P.IIBB</th>
              <th className="p-2 text-right">P.IVA</th>
              <th className="p-2 text-right">Costo actual</th>
              <th className="p-2 text-right">Costo comp.</th>
              <th className="p-2 text-right">Dif.</th>
              <th className="p-2 text-right">Costo</th>
            </tr>
          </thead>
          <tbody>
            {filas.map((f, idx) => {
              const actual = f.id_producto ? costoProd.get(f.id_producto) : undefined;
              // Costo comp. = X (sin descuento, sin IVA, sin percepciones). Regla única en lib/costo-renglon.ts.
              const dtoX = descuentoDeRenglon(comoRenglon(f));
              // Con D-02/D-03 el importe ya trae todos los descuentos: X por unidad de stock = precio / factor.
              const unitario = f.dto2 > 0 || f.dto3 > 0 ? r2(f.precio / (f.factor || 1)) : costoXDeRenglon(comoRenglon(f));
              // Sin precio (0) no hay costo que comparar ni aplicar.
              const dif = unitario > 0 && actual && actual > 0 ? (unitario / actual - 1) * 100 : null;
              return (
                <tr key={f.id_item} className="border-t border-line">
                  <td className="p-2">
                    <ProductoInput className={`${input} min-w-64 font-medium`} etiqueta={`Producto del renglón ${f.id_item}`} id={f.id_producto} nombre={f.id_producto ? nombreProd.get(f.id_producto) ?? "Producto" : ""} onElegir={(id) => setDato(f.id_item, { id_producto: id })} onEscanear={() => setEscaner(f.id_item)} />
                    <input className={`${input} mt-1 text-xs`} aria-label={`Descripción del renglón ${f.id_item}`} value={f.descripcion} maxLength={250} onChange={(e) => setDato(f.id_item, { descripcion: e.target.value })} />
                  </td>
                  <td className="p-2 text-right tabular-nums">{f.id_producto ? stockProd.get(f.id_producto) ?? "—" : "—"}</td>
                  <td className="p-2"><NumeroInput className={`${numInput} w-[60px]`} aria-label="Cantidad" valor={f.cantidad} onValor={(v) => setFila(f.id_item, "cantidad", v)} /></td>
                  <td className="p-2"><NumeroInput className={`${numInput} w-[60px]`} aria-label="Factor" valor={f.factor} onValor={(v) => setFila(f.id_item, "factor", v)} /></td>
                  <td className="p-2"><NumeroInput className={`${numInput} w-28`} aria-label="Precio" valor={f.precio} onValor={(v) => setFila(f.id_item, "precio", v)} /></td>
                  <td className="p-2"><NumeroInput className={`${numInput} w-[60px]`} aria-label="Descuento %" valor={f.dto} onValor={(v) => setFila(f.id_item, "dto", v)} /></td>
                  <td className="p-2"><NumeroInput className={`${numInput} w-[60px]`} aria-label="Descuento 2 %" valor={f.dto2} onValor={(v) => setFila(f.id_item, "dto2", v)} /></td>
                  <td className="p-2"><NumeroInput className={`${numInput} w-[60px]`} aria-label="Descuento 3 %" valor={f.dto3} onValor={(v) => setFila(f.id_item, "dto3", v)} /></td>
                  <td className="p-2"><select className={`${numInput} w-24`} value={String(f.iva)} onChange={(e) => setFila(f.id_item, "iva", e.target.value)} title="IVA del renglón: No (0%) o Sí con su alícuota">{[0, 10.5, 21, 27].includes(f.iva) ? null : <option value={String(f.iva)}>Sí {f.iva}%</option>}<option value="0">No</option><option value="10.5">Sí 10,5%</option><option value="21">Sí 21%</option><option value="27">Sí 27%</option></select></td>
                  <td className="p-2"><NumeroInput className={`${numInput} w-28 font-semibold`} aria-label="Importe" valor={f.importe} onValor={(v) => setFila(f.id_item, "importe", v)} /></td>
                  <td className="p-2 text-right">{money(r2(f.importe * f.iva / 100))}</td>
                  <td className="p-2"><label className="mb-1 flex items-center gap-1 text-[11px] text-muted"><input type="checkbox" checked={siPerc[`${f.id_item}:iibb`] ?? ((perc[idx]?.iibb ?? 0) > 0)} onChange={(e) => { setSiPerc((m) => ({ ...m, [`${f.id_item}:iibb`]: e.target.checked })); if (!e.target.checked) setPerc(f.id_item, "iibb", "0"); }} />Sí</label>{(siPerc[`${f.id_item}:iibb`] ?? ((perc[idx]?.iibb ?? 0) > 0)) && <input className={`${numInput} w-20`} value={perc[idx]?.iibb ?? 0} onChange={(e) => setPerc(f.id_item, "iibb", e.target.value)} inputMode="decimal" title="Percepción IIBB de este renglón (obligatorio si es Sí)" aria-invalid={!((perc[idx]?.iibb ?? 0) > 0)} />}</td>
                  <td className="p-2"><label className="mb-1 flex items-center gap-1 text-[11px] text-muted"><input type="checkbox" checked={siPerc[`${f.id_item}:iva`] ?? ((perc[idx]?.iva ?? 0) > 0)} onChange={(e) => { setSiPerc((m) => ({ ...m, [`${f.id_item}:iva`]: e.target.checked })); if (!e.target.checked) setPerc(f.id_item, "iva", "0"); }} />Sí</label>{(siPerc[`${f.id_item}:iva`] ?? ((perc[idx]?.iva ?? 0) > 0)) && <input className={`${numInput} w-20`} value={perc[idx]?.iva ?? 0} onChange={(e) => setPerc(f.id_item, "iva", e.target.value)} inputMode="decimal" title="Percepción IVA de este renglón (obligatorio si es Sí)" aria-invalid={!((perc[idx]?.iva ?? 0) > 0)} />}</td>
                  <td className="p-2 text-right">{actual != null && actual > 0 ? money(actual) : "—"}</td>
                  <td className="p-2 text-right font-semibold">{money(unitario)}</td>
                  <td className={`p-2 text-right ${dif == null ? "text-muted" : dif > 0 ? "text-accent" : "text-neutral-600"}`}
                    title={`Costo comp. = X (sin descuento, sin IVA): ${money(unitario)}
Importe ${money(f.importe)} ÷ (1 − ${dtoX > 0 ? dtoX + "%" : "0%"} de descuento) ÷ ${f.cantidad} ÷ factor ${f.factor}
Costo actual (costo base): ${actual != null && actual > 0 ? money(actual) : "—"}
Descuento del renglón: ${dtoX > 0 ? dtoX + "%" : "0% (sin descuento)"}`}>
                    {dif == null ? "—" : `${dif > 0 ? "+" : ""}${dif.toFixed(1)}%`}
                  </td>
                  <td className="p-2 text-right">
                    {f.id_producto !== original.get(f.id_item)?.id_producto ? (
                      <span className="text-xs text-muted">guardá primero</span>
                    ) : !(unitario > 0) ? (
                      <span className="text-xs text-muted">sin precio</span>
                    ) : actual != null && f.id_producto && (actual <= 0 || Math.abs(actual - unitario) > 0.01) ? (
                      <button
                        type="button"
                        onClick={() => aplicarCosto(f.id_item, unitario)}
                        disabled={aplicando !== null}
                        className="rounded border border-line px-2 py-1 text-xs font-semibold hover:bg-hover disabled:opacity-40"
                        title={`Aplicar ${money(unitario)} como costo de ${nombreProd.get(f.id_producto) ?? "el producto"}`}
                      >
                        {aplicando === f.id_item ? "…" : "Actualizar"}
                      </button>
                    ) : (
                      <span className="text-xs text-muted">al día</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* En celular, cada renglón es una tarjeta con los campos a la vista. */}
      <ul className="space-y-3 md:hidden">
        {filas.map((f, idx) => {
          const actual = f.id_producto ? costoProd.get(f.id_producto) : undefined;
          const dtoX = descuentoDeRenglon(comoRenglon(f));
          const unitario = costoXDeRenglon(comoRenglon(f));
          const dif = unitario > 0 && actual && actual > 0 ? (unitario / actual - 1) * 100 : null;
          const iibbSi = siPerc[`${f.id_item}:iibb`] ?? ((perc[idx]?.iibb ?? 0) > 0);
          const ivaSi = siPerc[`${f.id_item}:iva`] ?? ((perc[idx]?.iva ?? 0) > 0);
          return (
            <li key={f.id_item} className="space-y-2 rounded-xl border border-line bg-panel p-3">
              <div>
                <ProductoInput
                  className={`${input} font-medium`}
                  etiqueta={`Producto del renglón ${f.id_item}`}
                  id={f.id_producto}
                  nombre={f.id_producto ? nombreProd.get(f.id_producto) ?? "Producto" : ""}
                  onElegir={(id) => setDato(f.id_item, { id_producto: id })}
                  onEscanear={() => setEscaner(f.id_item)}
                />
                <input
                  className={`${input} mt-1 text-xs`}
                  aria-label={`Descripción del renglón ${f.id_item}`}
                  value={f.descripcion}
                  maxLength={250}
                  onChange={(e) => setDato(f.id_item, { descripcion: e.target.value })}
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="block text-xs">
                  <span className="mb-0.5 block font-semibold text-muted">Cantidad</span>
                  <NumeroInput className={`${numInput} w-full`} aria-label="Cantidad" valor={f.cantidad} onValor={(v) => setFila(f.id_item, "cantidad", v)} />
                </label>
                <label className="block text-xs">
                  <span className="mb-0.5 block font-semibold text-muted">Factor</span>
                  <NumeroInput className={`${numInput} w-full`} aria-label="Factor" valor={f.factor} onValor={(v) => setFila(f.id_item, "factor", v)} />
                </label>
                <label className="block text-xs">
                  <span className="mb-0.5 block font-semibold text-muted">Precio</span>
                  <NumeroInput className={`${numInput} w-full`} aria-label="Precio" valor={f.precio} onValor={(v) => setFila(f.id_item, "precio", v)} />
                </label>
                <label className="block text-xs">
                  <span className="mb-0.5 block font-semibold text-muted">Descuento %</span>
                  <NumeroInput className={`${numInput} w-full`} aria-label="Descuento %" valor={f.dto} onValor={(v) => setFila(f.id_item, "dto", v)} />
                </label>
                <label className="block text-xs">
                  <span className="mb-0.5 block font-semibold text-muted">Dto2 %</span>
                  <NumeroInput className={`${numInput} w-full`} aria-label="Descuento 2 %" valor={f.dto2} onValor={(v) => setFila(f.id_item, "dto2", v)} />
                </label>
                <label className="block text-xs">
                  <span className="mb-0.5 block font-semibold text-muted">Dto3 % (promo)</span>
                  <NumeroInput className={`${numInput} w-full`} aria-label="Descuento 3 %" valor={f.dto3} onValor={(v) => setFila(f.id_item, "dto3", v)} />
                </label>
                <label className="block text-xs">
                  <span className="mb-0.5 block font-semibold text-muted">IVA</span>
                  <select className={`${numInput} w-full`} value={String(f.iva)} onChange={(e) => setFila(f.id_item, "iva", e.target.value)}>
                    {[0, 10.5, 21, 27].includes(f.iva) ? null : <option value={String(f.iva)}>Sí {f.iva}%</option>}
                    <option value="0">No</option>
                    <option value="10.5">Sí 10,5%</option>
                    <option value="21">Sí 21%</option>
                    <option value="27">Sí 27%</option>
                  </select>
                </label>
                <label className="block text-xs">
                  <span className="mb-0.5 block font-semibold text-muted">Importe</span>
                  <NumeroInput className={`${numInput} w-full font-semibold`} aria-label="Importe" valor={f.importe} onValor={(v) => setFila(f.id_item, "importe", v)} />
                </label>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-lg border border-line p-2">
                  <label className="flex items-center gap-2 text-xs font-semibold">
                    <input
                      type="checkbox"
                      checked={iibbSi}
                      onChange={(e) => {
                        setSiPerc((m) => ({ ...m, [`${f.id_item}:iibb`]: e.target.checked }));
                        if (!e.target.checked) setPerc(f.id_item, "iibb", "0");
                      }}
                    />
                    P.IIBB
                  </label>
                  {iibbSi && (
                    <input
                      className={`${numInput} mt-1 w-full`}
                      value={perc[idx]?.iibb ?? 0}
                      onChange={(e) => setPerc(f.id_item, "iibb", e.target.value)}
                      inputMode="decimal"
                      aria-label="Percepción IIBB del renglón"
                      aria-invalid={!((perc[idx]?.iibb ?? 0) > 0)}
                    />
                  )}
                </div>
                <div className="rounded-lg border border-line p-2">
                  <label className="flex items-center gap-2 text-xs font-semibold">
                    <input
                      type="checkbox"
                      checked={ivaSi}
                      onChange={(e) => {
                        setSiPerc((m) => ({ ...m, [`${f.id_item}:iva`]: e.target.checked }));
                        if (!e.target.checked) setPerc(f.id_item, "iva", "0");
                      }}
                    />
                    P.IVA
                  </label>
                  {ivaSi && (
                    <input
                      className={`${numInput} mt-1 w-full`}
                      value={perc[idx]?.iva ?? 0}
                      onChange={(e) => setPerc(f.id_item, "iva", e.target.value)}
                      inputMode="decimal"
                      aria-label="Percepción IVA del renglón"
                      aria-invalid={!((perc[idx]?.iva ?? 0) > 0)}
                    />
                  )}
                </div>
              </div>

              <div className="rounded-lg bg-hover p-2 text-xs">
                <p>
                  Stock del producto:{" "}
                  <b className="tabular-nums">{f.id_producto ? stockProd.get(f.id_producto) ?? "—" : "sin vincular"}</b>
                </p>
                <p className="mt-1">
                  Costo actual: <b>{actual != null && actual > 0 ? money(actual) : "—"}</b> · Costo comp.:{" "}
                  <b title={`X = importe ${money(f.importe)} ÷ (1 − ${dtoX > 0 ? dtoX + "%" : "0%"}) ÷ ${f.cantidad} ÷ factor ${f.factor}`}>
                    {money(unitario)}
                  </b>
                  {dif != null && (
                    <span className={dif > 0 ? "text-accent" : "text-neutral-600"}>
                      {" "}· Dif. {dif > 0 ? "+" : ""}{dif.toFixed(1)}%
                    </span>
                  )}
                </p>
                <div className="mt-1">
                  {f.id_producto !== original.get(f.id_item)?.id_producto ? (
                    <span className="text-muted">guardá primero</span>
                  ) : !(unitario > 0) ? (
                    <span className="text-muted">sin precio</span>
                  ) : actual != null && f.id_producto && (actual <= 0 || Math.abs(actual - unitario) > 0.01) ? (
                    <button
                      type="button"
                      onClick={() => aplicarCosto(f.id_item, unitario)}
                      disabled={aplicando !== null}
                      className="rounded border border-line bg-panel px-2 py-1 text-xs font-semibold hover:bg-hover disabled:opacity-40"
                    >
                      {aplicando === f.id_item ? "…" : `Actualizar costo a ${money(unitario)}`}
                    </button>
                  ) : (
                    <span className="text-muted">costo al día</span>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ul>

      {/* Tabla de Comparaciones: la cadena de costos del renglón elegido (misma regla que lib/calculos-costos.ts). */}
      {filas.length > 0 && (() => {
        const f = filas.find((x) => x.id_item === idCompara) ?? filas[0];
        const idx = filas.indexOf(f);
        const unidades = r2((f.cantidad || 0) * (f.factor || 1));
        // Con D-02/D-03 el importe ya trae todos los descuentos: X es precio unitario × cantidad (bruto).
        // Sin ellos se mantiene el criterio de siempre (X derivado del importe con el D% del renglón).
        const X = f.dto2 > 0 || f.dto3 > 0 ? r2(f.precio * (f.cantidad || 0)) : r2(costoXDeRenglon(comoRenglon(f)) * unidades);
        const pIibb = perc[idx]?.iibb ?? 0, pIva = perc[idx]?.iva ?? 0;
        const c = calcular({ X, descPct: f.dto, desc2Pct: f.dto2, desc3Pct: f.dto3, ivaPct: f.iva, piibbPct: 0, pivaPct: 0 });
        const finalTotal = r2(c.costo03 + c.iva + pIibb + pIva);
        const unitFinal = unidades > 0 ? finalTotal / unidades : 0;
        const pctIibb = c.costo03 > 0 ? r2(pIibb / c.costo03 * 100) : 0;
        const pctIva = c.costo03 > 0 ? r2(pIva / c.costo03 * 100) : 0;
        const stockActual = f.id_producto ? stockProd.get(f.id_producto) ?? null : null;
        const linea = (k: string, v: ReactNode) => (
          <div key={k} className="flex items-baseline justify-between gap-3 border-t border-line py-1">
            <span className="text-muted">{k}</span><span className="text-right font-mono tabular-nums">{v}</span>
          </div>
        );
        const fracciones: [string, number][] = [["x250", 0.25], ["x500", 0.5], ["x1", 1], ["x3", 3], ["x5", 5]];
        return (
          <section className="rounded-xl border border-line bg-panel p-4">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold uppercase tracking-wide">Tabla de comparaciones</h2>
              <select value={f.id_item} onChange={(e) => setIdCompara(Number(e.target.value))} aria-label="Renglón de la comparación"
                className="max-w-full rounded-lg border border-line bg-panel px-2 py-1 text-xs">
                {filas.map((x) => <option key={x.id_item} value={x.id_item}>{x.descripcion || `Renglón ${x.id_item}`}</option>)}
              </select>
            </div>
            <div className="text-sm">
              {linea("Costo-01 sin impuestos, sin descuentos", money(c.costo01))}
              {linea(`Descuento-01 % (${nf(f.dto)})`, money(c.desc01))}
              {linea(`Descuento-02 % (${nf(f.dto2)})`, money(c.desc02))}
              {linea("Costo-01 menos descuento-01 menos descuento-02", money(c.costo02))}
              {linea(`Descuento-03 % (${nf(f.dto3)})`, money(c.desc03))}
              {linea("Costo-02 menos descuento-03", money(c.costo03))}
              {linea(`IVA % (${nf(f.iva)})`, money(c.iva))}
              {linea(`P.IIBB % (${nf(pctIibb)})`, money(pIibb))}
              {linea(`P.IVA % (${nf(pctIva)})`, money(pIva))}
              {linea("Costo-03 más IVA más P.IIBB más P.IVA", <b>{money(finalTotal)}</b>)}
              {linea("Cantidad", nf(unidades))}
              {linea("Costo final unitario (para fraccionados)", <b>{money(unitFinal)}</b>)}
              {fracciones.map(([t, k]) => linea(t, money(unitFinal * k)))}
              {stockActual != null && linea(`Stock actual · ${stock ? "suma" : "sin efecto"} ${nf(unidades)} · queda`, `${nf(stockActual)} → ${nf(r2(stockActual + (stock ? unidades : 0)))}`)}
            </div>
            {f.dto3 > 0 && (
              <p className="mt-2 text-xs text-muted">Aviso: el Dto3 es un descuento ocasional (promo) para cuadrar el costo final; dejalo en 0 si no corresponde.</p>
            )}
          </section>
        );
      })()}

      {/* Cuenta corriente: saldo actual ± el total del comprobante = saldo nuevo. El signo sale del tipo. */}
      {!esTransferencia && (
        <section className="rounded-xl border border-line bg-panel p-4">
          <h2 className="mb-2 text-sm font-bold uppercase tracking-wide">Cuenta corriente</h2>
          {saldoProveedor == null ? (
            <p className="text-sm text-muted">El proveedor no tiene saldo cargado en cuentas_proveedor.</p>
          ) : (() => {
            const signo = /NOTA_CREDITO|RECIBO/i.test(tipo) ? -1 : 1;
            const efecto = ctaCte ? r2(signo * totalN) : 0;
            return (
              <div className="text-sm">
                <div className="flex items-baseline justify-between gap-3 border-t border-line py-1">
                  <span className="text-muted">Saldo actual</span><span className="font-mono tabular-nums">{money(saldoProveedor)}</span>
                </div>
                <div className="flex items-baseline justify-between gap-3 border-t border-line py-1">
                  <span className="text-muted">Este comprobante {ctaCte ? (efecto >= 0 ? "(suma deuda)" : "(resta deuda)") : "(no imputa)"}</span>
                  <span className="font-mono tabular-nums">{efecto >= 0 ? "+" : ""}{money(efecto)}</span>
                </div>
                <div className="flex items-baseline justify-between gap-3 border-t border-line py-1">
                  <span className="text-muted">Saldo nuevo</span><b className="font-mono tabular-nums">{money(r2(saldoProveedor + efecto))}</b>
                </div>
              </div>
            );
          })()}
          <p className="mt-2 text-xs text-muted">El signo lo fija la regla del proveedor para este tipo (comprobante: suma deuda; nota de crédito o recibo: resta).</p>
        </section>
      )}

      {!ctaCte && !esTransferencia && <p className="text-sm text-muted">No imputa a cuenta corriente: el total y el cuadre de abajo son informativos, no frenan.</p>}
      <div className="grid gap-2 text-sm sm:grid-cols-2">
        <p>Suma de ítems: <b>{money(sumaItems)}</b> / Subtotal: <b>{money(subtotalN)}</b>{" "}
          {filas.length === 0
            ? <span className="font-bold text-muted">sin renglones cargados</span>
            : <span className={okItems ? "font-bold text-neutral-600" : "font-bold text-accent"}>{okItems ? "CUADRA" : "NO CUADRA"}</span>}
          {cuadre.excluyeBonificaciones && <span className="text-xs text-muted"> (sin las bonificaciones de {money(cuadre.bonificaciones)}; el subtotal del papel las deja afuera)</span>}</p>
        <p>Subtotal{dtoGeneral > 0 ? ` − descuento general ${money(dtoGeneral)}` : ""} + IVA + percepciones: <b>{money(totalCalc)}</b> / Total: <b>{money(totalN)}</b>{" "}
          <span className={okTotal ? "font-bold text-neutral-600" : "font-bold text-accent"}>{okTotal ? "CUADRA" : "NO CUADRA"}</span></p>
      </div>
      <p className="text-xs text-muted">Regla del descuento: el subtotal ya viene con los descuentos de los renglones. Si escribís un Descuento (el total del comprobante), sólo se resta lo que supera a esos descuentos, así no se resta dos veces. Las retenciones no suman. No cambia costos. Las bonificaciones (Dto 99,99%) a veces quedan fuera del subtotal del papel y a veces adentro: el cuadre acepta las dos lecturas y lo avisa.</p>

      {msg && <p role="status" className="text-sm font-semibold">{msg}</p>}

      {/* Barra de acciones: queda pegada abajo mientras se recorre el comprobante, así no hay que
          volver al final para guardar o aplicar. En el celular los botones se acomodan en dos filas. */}
      <div className="sticky bottom-0 z-20 flex flex-wrap items-center gap-2 rounded-xl border border-line bg-panel/95 px-3 py-2 shadow-[0_-6px_16px_rgba(0,0,0,0.06)] backdrop-blur">
        <button onClick={guardar} disabled={busy !== ""} className="rounded-lg border border-line px-3 py-1.5 text-sm font-semibold disabled:opacity-40">
          {busy === "guardar" ? "Guardando…" : "Guardar cambios"}
        </button>
        <button onClick={confirmarDatos} disabled={aprobado || estado === "CARGADO" || faltaTotal || faltaNumero || busy !== ""}
          title="Paso 1: confirma los requeridos (proveedor, fecha, tipo, número, fecha del comprobante y total). No aplica efectos."
          className="rounded-lg bg-accent px-3 py-1.5 text-sm font-semibold text-accent-fg disabled:opacity-40">
          {estado === "CARGADO" ? "Datos confirmados ✓" : "1 · Confirmar datos"}
        </button>
        <button onClick={aplicarEfectos} disabled={aprobado || estado !== "CARGADO" || busy !== ""}
          title="Paso 2: Aprobar = SÍ. Aplica cuenta, stock y costo según la regla del proveedor para este tipo. Solo con los datos confirmados."
          className="rounded-lg bg-accent px-3 py-1.5 text-sm font-semibold text-accent-fg disabled:opacity-40">
          {busy === "aprobar" ? "Aplicando…" : "2 · Aplicar efectos"}
        </button>
        {aprobado && (
          <button onClick={abrirCorreccion} disabled={busy !== "" || corrBusy}
            title="Aplica o revierte los efectos ya aplicados (cuenta, stock, costo) con vista previa. No cambia la regla del proveedor."
            className="rounded-lg border border-line bg-panel px-4 py-2 text-sm font-semibold disabled:opacity-40">
            {corrBusy ? "Preparando…" : "Corregir efectos"}
          </button>
        )}
        <div className="ml-auto flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
          <label className="flex items-center gap-1.5" title={conEfectos ? "Ya aplicado: para cambiarlo usá «Corregir efectos»." : "Precargado desde la regla del proveedor para este tipo. Se puede cambiar por comprobante."}><input type="checkbox" checked={ctaCte} onChange={(e) => setCtaCte(e.target.checked)} disabled={conEfectos} /> Cuenta</label>
          <label className="flex items-center gap-1.5" title={conEfectos ? "Ya aplicado: para cambiarlo usá «Corregir efectos»." : "Precargado desde la regla del proveedor para este tipo. Se puede cambiar por comprobante."}><input type="checkbox" checked={stock} onChange={(e) => setStock(e.target.checked)} disabled={conEfectos} /> Stock</label>
          <label className="flex items-center gap-1.5" title={conEfectos ? "Ya aplicado: para cambiarlo usá «Corregir efectos»." : "Precargado desde la regla del proveedor para este tipo. Se puede cambiar por comprobante."}><input type="checkbox" checked={costo} onChange={(e) => setCosto(e.target.checked)} disabled={conEfectos} /> Costo</label>
        </div>
      </div>

      {previa && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onKeyDown={(e) => { if (e.key === "Escape") cancelarEfectos(); }}>
          <div role="dialog" aria-modal="true" aria-labelledby="titulo-costos" className="max-h-[85vh] w-full max-w-lg space-y-3 overflow-y-auto rounded-xl border border-line bg-panel p-4 text-sm">
            <h2 id="titulo-costos" className="text-base font-bold">Aplicar efectos: costos de este comprobante</h2>
            <ul className="grid grid-cols-2 gap-1">
              <li>Suben: <b>{previa.sube}</b></li>
              <li>Bajan: <b>{previa.baja}</b></li>
              <li>Sin cambio: <b>{previa.igual}</b></li>
              <li>Nuevos (sin costo previo): <b>{previa.nuevo}</b></li>
            </ul>
            <p>Se aplican solos los costos que suben y los nuevos (costo base sin descuento ni IVA). Los que bajan no se aplican: decidilos después con el botón Actualizar de cada renglón. No modifica comprobantes ni historial anteriores.</p>
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" autoFocus onClick={cancelarEfectos} className="rounded-lg border border-line px-4 py-2 font-semibold">Cancelar (no aplicar nada)</button>
              <button type="button" onClick={() => enviarEfectos()} className="rounded-lg bg-accent px-4 py-2 font-semibold text-accent-fg">Aprobar</button>
            </div>
          </div>
        </div>
      )}

      {corr && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onKeyDown={(e) => { if (e.key === "Escape" && !corrBusy) setCorr(null); }}>
          <div role="dialog" aria-modal="true" aria-labelledby="titulo-corregir" className="max-h-[85vh] w-full max-w-lg space-y-3 overflow-y-auto rounded-xl border border-line bg-panel p-4 text-sm">
            <h2 id="titulo-corregir" className="text-base font-bold">Corregir efectos de este comprobante aprobado</h2>
            <p className="text-muted">
              Aplicado hoy: <b>cuenta {corr.actual.ctaCte ? "SÍ" : "NO"}</b> · <b>stock {corr.actual.stock ? "SÍ" : "NO"}</b> · <b>costo {corr.actual.costo ? "SÍ" : "NO"}</b>.
              Elegí libremente por ESTE comprobante (la regla del proveedor es solo la sugerencia inicial).
              Lo que falta se aplica y lo que sobra se revierte. No cambia la regla del proveedor.
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="block text-xs font-semibold text-muted">Cuenta corriente
                <select className={`${input} mt-1`} value={corrAcciones.cta} onChange={(e) => cambiarAccion("cta", e.target.value)} disabled={corrBusy}>
                  <option value="sin_accion">No imputa</option>
                  <option value="suma">Suma deuda</option>
                  <option value="resta">Resta deuda</option>
                </select>
              </label>
              <label className="block text-xs font-semibold text-muted">Stock
                <select className={`${input} mt-1`} value={corrAcciones.stock} onChange={(e) => cambiarAccion("stock", e.target.value)} disabled={corrBusy}>
                  <option value="sin_accion">No mueve stock</option>
                  <option value="suma">Suma stock</option>
                  <option value="resta">Resta stock</option>
                </select>
              </label>
            </div>
            <label className="flex items-center gap-2 text-base font-semibold"><input type="checkbox" className="size-5" checked={corrAcciones.costo} onChange={cambiarCosto} disabled={corrBusy} /> Costo (aplica el costo de este comprobante)</label>

            {corr.cuenta && (
              <p>Deuda del proveedor: <b>{money(corr.cuenta.antes)} → {money(corr.cuenta.despues)}</b> ({corr.propuesto.ctaCte ? (corr.cuenta.signo >= 0 ? "suma" : "resta") : "se deshace"} el total {money(totalN)}).</p>
            )}

            {corr.stock.length > 0 && (
              <div>
                <p className="font-semibold">Stock {corr.propuesto.stock ? "a aplicar" : "a quitar"}:</p>
                <ul className="mt-1 space-y-0.5">
                  {corr.stock.map((s) => (
                    <li key={s.id_producto}>{s.nombre}: {nf(s.antes)} → <b>{nf(s.despues)}</b> ({s.delta > 0 ? "+" : ""}{nf(s.delta)})</li>
                  ))}
                </ul>
              </div>
            )}

            {corr.costos.modo === "aplicar" && (
              <div>
                <p>Costos (base, sin descuento ni IVA): suben <b>{corr.costos.sube}</b> · bajan <b>{corr.costos.baja}</b> · nuevos <b>{corr.costos.nuevo}</b> · sin cambio <b>{corr.costos.igual}</b>.</p>
                {corr.costos.detalle.length > 0 && (
                  <ul className="mt-1 space-y-0.5">
                    {corr.costos.detalle.map((d) => (
                      <li key={d.id_producto}>{d.nombre}: {money(d.antes)} → <b>{money(d.despues)}</b></li>
                    ))}
                  </ul>
                )}
              </div>
            )}
            {corr.costos.modo === "revertir" && corr.costos.detalle.length > 0 && (
              <div>
                <p className="font-semibold">Se devuelve el costo anterior de:</p>
                <ul className="mt-1 space-y-0.5">
                  {corr.costos.detalle.map((d) => (
                    <li key={d.id_producto}>{d.nombre}: {money(d.antes)} → <b>{money(d.despues)}</b>{d.omite ? " (no se revierte: otro lo cambió después)" : ""}</li>
                  ))}
                </ul>
              </div>
            )}

            {corr.avisos.length > 0 && (
              <ul className="space-y-1 rounded-lg border border-line bg-hover px-3 py-2 text-xs">
                {corr.avisos.map((a, i) => <li key={i}>• {a}</li>)}
              </ul>
            )}
            {corr.bloqueos.length > 0 && (
              <ul className="space-y-1 text-xs font-semibold text-accent">
                {corr.bloqueos.map((b, i) => <li key={i}>{b}</li>)}
              </ul>
            )}

            <label className="block">
              <span className="mb-1 block font-semibold">Motivo *</span>
              <textarea className={`${input} min-h-16`} value={motivo} onChange={(e) => setMotivo(e.target.value)} disabled={corrBusy}
                placeholder="Por qué se corrigen los efectos (queda en la auditoría)" />
            </label>
            {corrMsg && <p role="status" className="font-semibold text-accent">{corrMsg}</p>}
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" autoFocus onClick={() => setCorr(null)} disabled={corrBusy} className="rounded-lg border border-line px-4 py-2 font-semibold disabled:opacity-40">Cancelar</button>
              <button type="button" onClick={corregirEfectos} disabled={corrBusy || corr.bloqueado}
                className="rounded-lg bg-accent px-4 py-2 font-semibold text-accent-fg disabled:opacity-40">
                {corrBusy ? "Corrigiendo…" : "Corregir efectos"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Cámara del renglón: escanea el código de barras y vincula el producto. Pensado para tablet. */}
      {escaner !== null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3" role="dialog" aria-modal="true" aria-label="Escanear producto">
          <div className="w-full max-w-md rounded-2xl border border-line bg-panel p-4">
            <div className="mb-3 flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-bold">Escanear producto</p>
                <p className="text-xs text-muted">Renglón {escaner} · apuntá al código de barras</p>
              </div>
              <button type="button" onClick={() => setEscaner(null)}
                className="rounded-xl border border-line px-3 py-2 text-sm font-semibold hover:bg-hover touch-manipulation">
                Cerrar
              </button>
            </div>
            <LectorCodigo soloCamara abrirInicial onLeer={(codigo) => vincularPorCodigo(escaner, codigo)} />
            <p className="mt-2 text-xs text-muted">Si el producto no está en el catálogo, buscalo por nombre en el renglón.</p>
          </div>
        </div>
      )}
    </div>
  );
}
