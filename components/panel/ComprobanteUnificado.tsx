"use client";

import { calcular } from "@/lib/calculos-costos";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";

type Comp = {
  id_comprobante: number; id_proveedor: number; tipo_comprobante: string; numero_comprobante: string; fecha_comprobante: string;
  subtotal: number; total_iva: number; total_percepciones: number; total_comprobante: number; estado: string;
  nota_revision: string | null; imputa_cta_cte: boolean; imputa_stock: boolean; cta_cte_aplicada_at: string | null;
  id_archivo_drive: string | null; perc_iibb?: number | null; perc_iva?: number | null; retenciones?: number | null;
  imputa_costo?: boolean | null; fecha_registro?: string | null; fecha_modificacion?: string | null;
  usuario_modificacion?: string | null; usuario_responsable?: string | null; aprobado_por?: string | null;
};
type ItemDb = {
  id_item: number; id_producto: number | null; descripcion_original: string; cantidad: number; precio_unitario: number;
  descuento_pct: number; importe_total: number; factor_unidad: number; estado_coincidencia: string;
  iva_pct?: number | null; perc_iibb?: number | null; perc_iva?: number | null;
};
type Fila = { id_item: number; descripcion: string; id_producto: number | null; cantidad: number; precio: number; dto: number; iva: number; importe: number; factor: number };
type Prod = { id_producto: number; nombre: string };
type Costo = { id_producto: number; costo_unitario: number };

const money = (n: number) => new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS" }).format(Number(n) || 0);
const r2 = (n: number) => Math.round(n * 100) / 100;
// Importe del renglón con el cálculo único (lib/calculos-costos): X = cantidad·precio, menos D% (sin impuestos).
const calcImporte = (cantidad: number, precio: number, dto: number) =>
  calcular({ X: cantidad * precio, descPct: dto, ivaPct: 0, piibbPct: 0, pivaPct: 0 }).total;
const num = (v: string) => { const n = Number(String(v).replace(",", ".")); return Number.isFinite(n) ? n : 0; };

export default function ComprobanteUnificado({ comp, items, proveedor, cuit, productos, costos, imagenUrl }: {
  comp: Comp; items: ItemDb[]; proveedor: string; cuit: string | null; productos: Prod[]; costos: Costo[]; imagenUrl: string | null;
}) {
  const [tipo, setTipo] = useState(comp.tipo_comprobante);
  const [numero, setNumero] = useState(comp.numero_comprobante);
  const [fecha, setFecha] = useState(comp.fecha_comprobante);
  const [subtotal, setSubtotal] = useState(String(comp.subtotal));
  const [iva, setIva] = useState(String(comp.total_iva));
  const [percIibb, setPercIibb] = useState(String(comp.perc_iibb ?? comp.total_percepciones ?? 0));
  const [percIva, setPercIva] = useState(String(comp.perc_iva ?? 0));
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
    iva: Number(i.iva_pct ?? 21), importe: Number(i.importe_total), factor: Number(i.factor_unidad) || 1,
  })));
  const [msg, setMsg] = useState("");
  const [aplicando, setAplicando] = useState<number | null>(null);
  const router = useRouter();
  const [busy, setBusy] = useState<"" | "guardar" | "aprobar">("");

  const nombreProd = useMemo(() => new Map(productos.map((p) => [p.id_producto, p.nombre])), [productos]);
  const costoProd = useMemo(() => new Map(costos.map((c) => [c.id_producto, Number(c.costo_unitario)])), [costos]);

  const descuentoTotal = r2(filas.reduce((a, f) => a + f.cantidad * f.precio * f.dto / 100, 0));
  const fh = (v?: string | null) => (v ? new Date(v).toLocaleString("es-AR") : "—");
  const sumaItems = r2(filas.reduce((a, f) => a + f.importe, 0));
  const subtotalN = num(subtotal), ivaN = num(iva), percIibbN = num(percIibb), percIvaN = num(percIva), totalN = num(total);
  const percTotal = r2(percIibbN + percIvaN);
  const totalCalc = r2(subtotalN + ivaN + percTotal);
  // Sin renglones cargados no hay suma que comparar: solo se exige que subtotal + IVA + percepciones = total.
  const okItems = filas.length === 0 || Math.abs(sumaItems - subtotalN) <= 1;
  const okTotal = Math.abs(totalCalc - totalN) <= 1;
  const editable = comp.estado !== "APROBADO";
  const esBorrador = comp.estado === "BORRADOR";
  // El número es el del comprobante (en una transferencia, el de operación): un ID del sistema no cuenta.
  const faltaNumero = numero.trim().length === 0 || /^(BORRADOR|TRANSF)-/.test(numero.trim());
  const faltaTotal = !(totalN > 0);
  // Ly: una transferencia (pago de Mercado Pago) no tiene renglones ni IVA: el importe ES el total.
  // El OCR la rotuló FACTURA_A; al corregir el tipo a TRANSFERENCIA se aprueba sin cuadre de ítems.
  const esTransferencia = /transferencia/i.test(tipo);

  function setFila(id: number, campo: "cantidad" | "precio" | "dto" | "iva", valor: string) {
    setFilas((xs) => xs.map((f) => {
      if (f.id_item !== id) return f;
      const n = campo === "iva" ? Math.min(100, Math.max(0, num(valor))) : Math.max(0, num(valor));
      const nueva = { ...f, [campo]: n } as Fila;
      nueva.importe = calcImporte(nueva.cantidad, nueva.precio, nueva.dto);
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
      return {
        id_item: f.id_item,
        iibb: percFila[f.id_item]?.iibb ?? iibb,
        iva: percFila[f.id_item]?.iva ?? piv,
      };
    });
  }
  const perc = percPorFila();
  const percSiSinImporte = filas.some((f, idx) => ((siPerc[`${f.id_item}:iibb`] ?? false) && !((perc[idx]?.iibb ?? 0) > 0)) || ((siPerc[`${f.id_item}:iva`] ?? false) && !((perc[idx]?.iva ?? 0) > 0)));
  const puedeAprobar = editable && !faltaTotal && !faltaNumero && !percSiSinImporte && !retSinImporte && (esTransferencia || (okItems && okTotal));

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

  async function guardar(): Promise<boolean> {
    setBusy("guardar"); setMsg("");
    const res = await fetch(`/api/admin/comprobantes/${comp.id_comprobante}/editar`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tipo_comprobante: tipo, numero_comprobante: numero,
        fecha_comprobante: fecha, subtotal: subtotalN, total_iva: ivaN, perc_iibb: percIibbN, perc_iva: percIvaN, retenciones: siRet ? num(retencion) : 0,
        total_comprobante: totalN, nota_revision: nota, imputa_costo: costo, imputa_cta_cte: ctaCte, imputa_stock: stock,
        items: filas.map((f, idx) => ({
          id_item: f.id_item, cantidad: f.cantidad, precio_unitario: f.precio, descuento_pct: f.dto,
          importe_total: f.importe, iva_pct: f.iva, perc_iibb: perc[idx].iibb, perc_iva: perc[idx].iva,
        })),
      }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy("");
    if (!res.ok && res.status !== 207) { setMsg(data.error ?? "No se pudo guardar"); return false; }
    if (res.status === 207) { setMsg(`Guardado con avisos: ${(data.errores ?? []).join("; ")}`); return true; }
    setMsg("Cambios guardados.");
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
    const res = await fetch(`/api/admin/comprobantes/${comp.id_comprobante}/confirmar`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ paso: 1 }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy("");
    if (!res.ok) { setMsg(data.error ?? "No se pudo confirmar los datos"); return; }
    setMsg("Datos confirmados (paso 1). Ahora podés aplicar los efectos (paso 2).");
    router.refresh();
  }

  // Paso 2: aplicar los efectos (cuenta, stock y costo) sobre un comprobante ya confirmado.
  async function aplicarEfectos() {
    if (!okTotal && !esTransferencia) { setMsg("Subtotal + IVA + percepciones no es igual al total: revisá los importes."); return; }
    const ok = await guardar();
    if (!ok) return;
    setBusy("aprobar"); setMsg("");
    const res = await fetch(`/api/admin/comprobantes/${comp.id_comprobante}/confirmar`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ paso: 2, nota, cta_cte: ctaCte, stock: esTransferencia ? false : stock }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy("");
    if (!res.ok) { setMsg(data.error ?? "No se pudieron aplicar los efectos"); return; }
    setMsg("Efectos aplicados (paso 2). " + ((data.pasos ?? []) as { detalle: string }[]).map((p) => p.detalle).join(" · "));
    router.refresh();
  }

  async function aprobar() {
    if (faltaNumero) { setMsg("Completá el número del comprobante antes de aprobar."); return; }
    if (faltaTotal) { setMsg("Completá el total del comprobante antes de aprobar."); return; }
    if (retSinImporte) { setMsg("La retención está en Sí sin importe: cargá el importe (mayor a 0) o dejala en No."); return; }
    if (percSiSinImporte) { setMsg("Hay percepciones marcadas en Sí sin importe: cargá el importe (mayor a 0) o dejalas en No."); return; }
    if (!esTransferencia && (!okItems || !okTotal)) { setMsg("Revisá los cuadres antes de aprobar (los importes tienen que cerrar)."); return; }
    const ok = await guardar();
    if (!ok) return;
    // Confirmación previa del efecto de costo (Sí/No). Aceptar = Sí; Cancelar = No: se aprueba igual, sin tocar costos.
    let aplicarCostos = false;
    if (!esTransferencia) {
      let sube = 0, baja = 0, igual = 0, nuevo = 0;
      for (const f of filas) {
        if (!f.id_producto || !(f.factor > 0)) continue;
        const nuevoX = r2(f.precio / f.factor);
        const act = costoProd.get(f.id_producto);
        if (!(act && act > 0)) nuevo++; else if (nuevoX > act + 0.005) sube++; else if (nuevoX < act - 0.005) baja++; else igual++;
      }
      if (sube + baja + nuevo > 0) {
        // Tres salidas explícitas: (1) Cancelar aquí = NO aprobar; (2) Aceptar aquí y luego Sí = aprobar con costos; (3) Aceptar y luego No = aprobar sin costos.
        const resumen = `Suben: ${sube} · Bajan: ${baja} · Sin cambio: ${igual} · Sin costo previo: ${nuevo}`;
        if (!window.confirm(`¿Aprobar este comprobante?\n\n${resumen}\n\nCancelar = NO aprobar (los cambios editados ya quedaron guardados). Aceptar = continuar con la aprobación.`)) { setMsg("Aprobación cancelada."); return; }
        aplicarCostos = window.confirm(
          `¿Aprobar CON costos o SIN costos?\n\nCon costos: se aplica el costo base (sin descuento ni IVA) de los productos. Solo este comprobante y a futuro: no modifica comprobantes ni historial anteriores. Reemplaza los costos vigentes: ¿es a propósito o fue sin querer?\n\nAceptar = aprobar CON costos · Cancelar = aprobar SIN costos (la aprobación sigue adelante).`);
      }
    }
    setBusy("aprobar"); setMsg("");
    const res = await fetch(`/api/admin/comprobantes/${comp.id_comprobante}/confirmar`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nota, cta_cte: ctaCte, stock: esTransferencia ? false : stock, aplicar_costos: aplicarCostos }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy("");
    if (!res.ok) { setMsg(data.error ?? "No se pudo aprobar"); return; }
    setMsg("Aprobado. " + ((data.pasos ?? []) as { detalle: string }[]).map((p) => p.detalle).join(" · "));
  }

  const input = "w-full rounded-lg border border-line bg-panel px-2 py-1.5 text-sm";
  const numInput = "rounded-lg border border-line bg-panel px-2 py-1.5 text-right text-sm tabular-nums";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/panel/ingreso/revision" className="text-sm underline">← Revisión</Link>
        <Link href="/panel/vistas/ingresos" className="text-sm underline">Ver renglones en Ingresos →</Link>
        <h1 className="text-xl font-bold">{tipo} {numero}</h1>
        <span className="rounded bg-hover px-2 py-0.5 text-xs font-semibold">{comp.estado}</span>
        {comp.cta_cte_aplicada_at && <span className="rounded bg-hover px-2 py-0.5 text-xs">cuenta corriente aplicada</span>}
        {comp.id_archivo_drive && <span className="text-xs text-muted">imagen: {comp.id_archivo_drive}</span>}
      </div>

      <div className="grid gap-3 rounded-xl border border-line bg-panel p-4 sm:grid-cols-2 lg:grid-cols-4">
        <label className="text-xs text-muted">IdComprobantes *<input className={input} value={comp.id_comprobante} readOnly /></label>
        <label className="text-xs text-muted">Fecha *<input className={input} value={fh(comp.fecha_registro)} readOnly /></label>
        <label className="text-xs text-muted">Proveedor *<input className={input} value={proveedor} readOnly /></label>
        <label className="text-xs text-muted">Cuit<input className={input} value={cuit ?? "—"} readOnly /></label>
        <label className="text-xs text-muted">Tipo *<input className={input} value={tipo} onChange={(e) => setTipo(e.target.value.toUpperCase())} disabled={!editable} /></label>
        <label className="text-xs text-muted">Numero *<input className={input} value={numero} onChange={(e) => setNumero(e.target.value)} disabled={!editable} /></label>
        <label className="text-xs text-muted">Fecha Comprobante *<input className={input} type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} disabled={!editable} /></label>
        <label className="text-xs text-muted">Subtotal<input className={numInput} value={subtotal} onChange={(e) => setSubtotal(e.target.value)} disabled={!editable} inputMode="decimal" /></label>
        <label className="text-xs text-muted">Descuento<input className={numInput} value={money(descuentoTotal)} readOnly /></label>
        <label className="text-xs text-muted">IVA<input className={numInput} value={iva} onChange={(e) => setIva(e.target.value)} disabled={!editable} inputMode="decimal" /></label>
        <label className="text-xs text-muted">Perc. IIBB<input className={numInput} value={percIibb} onChange={(e) => setPercIibb(e.target.value)} disabled={!editable} inputMode="decimal" /></label>
        <label className="text-xs text-muted">Perc. IVA<input className={numInput} value={percIva} onChange={(e) => setPercIva(e.target.value)} disabled={!editable} inputMode="decimal" /></label>
        <div className="text-xs text-muted"><label className="flex items-center gap-1"><input type="checkbox" checked={siRet} onChange={(e) => { setSiRet(e.target.checked); if (!e.target.checked) setRetencion("0"); }} disabled={!editable} />Retención (Sí/No)</label>{siRet && <input className={numInput} value={retencion} onChange={(e) => setRetencion(e.target.value)} disabled={!editable} inputMode="decimal" aria-invalid={retSinImporte} placeholder="Importe (obligatorio si es Sí)" title="La retención no suma al total del comprobante" />}{retSinImporte && <p className="mt-1 text-xs text-accent">Si marcás Sí, cargá el importe (mayor a 0).</p>}</div>
        <label className="text-xs text-muted">Total *<input className={numInput} value={total} onChange={(e) => setTotal(e.target.value)} disabled={!editable} inputMode="decimal" /></label>
        <label className="text-xs text-muted">Nota<input className={input} value={nota} onChange={(e) => setNota(e.target.value)} disabled={!editable} /></label>
        <label className="text-xs text-muted">Estado *<input className={input} value={comp.estado} readOnly /></label>
        <label className="text-xs text-muted">Modificación (fecha y hora)<input className={input} value={fh(comp.fecha_modificacion)} readOnly /></label>
        <label className="text-xs text-muted">Usuario<input className={input} value={comp.usuario_modificacion ?? comp.aprobado_por ?? comp.usuario_responsable ?? "—"} readOnly /></label>
      </div>

      {esBorrador && (
        <p className="rounded-lg border border-line bg-hover px-3 py-2 text-sm">
          Borrador: completá {faltaNumero ? "el número" : ""}{faltaNumero && faltaTotal ? " y " : ""}{faltaTotal ? "el total" : ""}
          {!faltaNumero && !faltaTotal ? "los datos y aprobá" : ""}. Después agregá los renglones.
        </p>
      )}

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

      <div className="overflow-x-auto rounded-xl border border-line">
        <table className="w-full text-sm">
          <thead className="bg-hover">
            <tr className="text-left">
              <th className="p-2">Producto / descripción</th>
              <th className="p-2 text-right">Cant.</th>
              <th className="p-2 text-right">Precio</th>
              <th className="p-2 text-right">Dto %</th>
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
              // Costo comp. = costo BRUTO limpio (sin descuento, IVA ni percepciones): precio_unitario / factor_unidad.
              const unitario = f.factor > 0 ? r2(f.precio / f.factor) : 0;
              const dif = actual && actual > 0 ? (unitario / actual - 1) * 100 : null;
              return (
                <tr key={f.id_item} className="border-t border-line">
                  <td className="p-2">
                    <p className="font-medium">{f.id_producto ? nombreProd.get(f.id_producto) ?? f.descripcion : f.descripcion}</p>
                    <p className="text-xs text-muted">{f.descripcion}{f.id_producto ? "" : " · sin vincular"}</p>
                  </td>
                  <td className="p-2"><input className={`${numInput} w-[60px]`} value={f.cantidad} onChange={(e) => setFila(f.id_item, "cantidad", e.target.value)} disabled={!editable} inputMode="decimal" /></td>
                  <td className="p-2"><input className={`${numInput} w-28`} value={f.precio} onChange={(e) => setFila(f.id_item, "precio", e.target.value)} disabled={!editable} inputMode="decimal" /></td>
                  <td className="p-2"><input className={`${numInput} w-[60px]`} value={f.dto} onChange={(e) => setFila(f.id_item, "dto", e.target.value)} disabled={!editable} inputMode="decimal" /></td>
                  <td className="p-2"><select className={`${numInput} w-24`} value={String(f.iva)} onChange={(e) => setFila(f.id_item, "iva", e.target.value)} disabled={!editable} title="IVA del renglón: No (0%) o Sí con su alícuota">{[0, 10.5, 21, 27].includes(f.iva) ? null : <option value={String(f.iva)}>Sí {f.iva}%</option>}<option value="0">No</option><option value="10.5">Sí 10,5%</option><option value="21">Sí 21%</option><option value="27">Sí 27%</option></select></td>
                  <td className="p-2 text-right font-semibold">{money(f.importe)}</td>
                  <td className="p-2 text-right">{money(r2(f.importe * f.iva / 100))}</td>
                  <td className="p-2"><label className="mb-1 flex items-center gap-1 text-[11px] text-muted"><input type="checkbox" checked={siPerc[`${f.id_item}:iibb`] ?? ((perc[idx]?.iibb ?? 0) > 0)} onChange={(e) => { setSiPerc((m) => ({ ...m, [`${f.id_item}:iibb`]: e.target.checked })); if (!e.target.checked) setPerc(f.id_item, "iibb", "0"); }} disabled={!editable} />Sí</label>{(siPerc[`${f.id_item}:iibb`] ?? ((perc[idx]?.iibb ?? 0) > 0)) && <input className={`${numInput} w-20`} value={perc[idx]?.iibb ?? 0} onChange={(e) => setPerc(f.id_item, "iibb", e.target.value)} disabled={!editable} inputMode="decimal" title="Percepción IIBB de este renglón (obligatorio si es Sí)" aria-invalid={!((perc[idx]?.iibb ?? 0) > 0)} />}</td>
                  <td className="p-2"><label className="mb-1 flex items-center gap-1 text-[11px] text-muted"><input type="checkbox" checked={siPerc[`${f.id_item}:iva`] ?? ((perc[idx]?.iva ?? 0) > 0)} onChange={(e) => { setSiPerc((m) => ({ ...m, [`${f.id_item}:iva`]: e.target.checked })); if (!e.target.checked) setPerc(f.id_item, "iva", "0"); }} disabled={!editable} />Sí</label>{(siPerc[`${f.id_item}:iva`] ?? ((perc[idx]?.iva ?? 0) > 0)) && <input className={`${numInput} w-20`} value={perc[idx]?.iva ?? 0} onChange={(e) => setPerc(f.id_item, "iva", e.target.value)} disabled={!editable} inputMode="decimal" title="Percepción IVA de este renglón (obligatorio si es Sí)" aria-invalid={!((perc[idx]?.iva ?? 0) > 0)} />}</td>
                  <td className="p-2 text-right">{actual != null ? money(actual) : "—"}</td>
                  <td className="p-2 text-right font-semibold">{money(unitario)}</td>
                  <td className={`p-2 text-right ${dif == null ? "text-muted" : dif > 0 ? "text-accent" : "text-green-600"}`}
                    title={`Costo comp. (bruto, sin descuento ni IVA): ${money(unitario)}
Costo actual (costo base): ${actual != null ? money(actual) : "—"}
Descuento del renglón: ${f.dto > 0 ? f.dto + "%" : "0% (sin descuento)"}`}>
                    {dif == null ? "—" : `${dif > 0 ? "+" : ""}${dif.toFixed(1)}%`}
                  </td>
                  <td className="p-2 text-right">
                    {actual != null && f.id_producto && Math.abs(actual - unitario) > 0.01 ? (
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

      <div className="grid gap-2 text-sm sm:grid-cols-2">
        <p>Suma de ítems: <b>{money(sumaItems)}</b> / Subtotal: <b>{money(subtotalN)}</b>{" "}
          <span className={okItems ? "font-bold text-green-600" : "font-bold text-accent"}>{okItems ? "CUADRA" : "NO CUADRA"}</span></p>
        <p>Subtotal + IVA + percepciones: <b>{money(totalCalc)}</b> / Total: <b>{money(totalN)}</b>{" "}
          <span className={okTotal ? "font-bold text-green-600" : "font-bold text-accent"}>{okTotal ? "CUADRA" : "NO CUADRA"}</span></p>
      </div>

      {msg && <p className="text-sm font-semibold">{msg}</p>}

      <div className="flex flex-wrap items-center gap-3">
        <button onClick={guardar} disabled={!editable || busy !== ""} className="rounded-lg border border-line px-4 py-2 text-sm font-semibold disabled:opacity-40">
          {busy === "guardar" ? "Guardando…" : "Guardar cambios"}
        </button>
        <button onClick={confirmarDatos} disabled={!editable || comp.estado === "CARGADO" || faltaTotal || faltaNumero || busy !== ""}
          title="Paso 1: confirma los requeridos (proveedor, fecha, tipo, número, fecha del comprobante y total). No aplica efectos."
          className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white disabled:opacity-40">
          {comp.estado === "CARGADO" ? "Datos confirmados ✓" : "1 · Confirmar datos"}
        </button>
        <button onClick={aplicarEfectos} disabled={!editable || comp.estado !== "CARGADO" || busy !== ""}
          title="Paso 2: aplica los efectos marcados (cuenta, stock y costo). Solo con los datos confirmados."
          className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white disabled:opacity-40">
          {busy === "aprobar" ? "Aplicando…" : "2 · Aplicar efectos"}
        </button>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={ctaCte} onChange={(e) => setCtaCte(e.target.checked)} disabled={!editable} /> Cuenta corriente</label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={stock} onChange={(e) => setStock(e.target.checked)} disabled={!editable} /> Stock</label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={costo} onChange={(e) => setCosto(e.target.checked)} disabled={!editable} /> Costo</label>
      </div>
    </div>
  );
}
