'use client';

import { useEffect, useMemo, useState } from 'react';
import { supabaseBrowser } from '@/lib/supabase/client';

type Item = { id_item: number; codigo: string | null; descripcion: string; cantidad: number; precio: number; dto: number; importe: number };
type Comp = {
  id_comprobante: number; estado: string; tipo_comprobante: string; numero_comprobante: string; fecha_comprobante: string;
  subtotal: number; total_iva: number; total_percepciones: number; total_comprobante: number; nota_revision: string | null;
  imputa_cta_cte: boolean; imputa_stock: boolean; proveedor: string | null; proveedor_cuit: string | null;
  id_archivo_drive: string | null; nombre_archivo: string | null; items: Item[];
};

const money = (n: number) => new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS' }).format(Number(n) || 0);
const num = (n: number) => new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 }).format(Number(n) || 0);

const btn: React.CSSProperties = { border: '1px solid #1d4ed8', background: '#2563eb', color: '#fff', padding: '10px 16px', borderRadius: 8, cursor: 'pointer', fontSize: 14, fontWeight: 600 };
const btn2: React.CSSProperties = { border: '1px solid #9ca3af', background: '#fff', color: '#111827', padding: '10px 16px', borderRadius: 8, cursor: 'pointer', fontSize: 14, fontWeight: 600 };

export default function RevisionComprobantes() {
  const supabase = useMemo(() => supabaseBrowser(), []);
  const [comps, setComps] = useState<Comp[]>([]);
  const [tab, setTab] = useState<'CARGADO' | 'REVISAR'>('CARGADO');
  const [selIdElegido, setSelId] = useState<number | null>(null);
  const [formPara, setFormPara] = useState<number | null | undefined>(undefined);
  const [nota, setNota] = useState('');
  // Ly: el OCR a veces rotula una transferencia como FACTURA_A (caso 708). El tipo se puede corregir acá.
  const [tipo, setTipo] = useState('');
  const [ctaCte, setCtaCte] = useState(true);
  const [stock, setStock] = useState(true);
  // Ly: tercer efecto. La migracion 20261117_efecto_costo agrega la columna imputa_costo y hace
  // que Aprobar aplique los costos del comprobante cuando el efecto esta activo.
  const [costo, setCosto] = useState(true);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  // Aplica la respuesta de la base (se llama desde promesas, nunca de forma síncrona en un efecto).
  function aplicarRespuesta(data: unknown, error: { message: string } | null, keepSel?: number | null) {
    if (error) { setMsg('Error: ' + error.message); setLoading(false); return; }
    setComps((data || []) as Comp[]);
    setLoading(false);
    if (keepSel !== undefined) setSelId(keepSel);
  }

  async function cargar(keepSel?: number | null) {
    setLoading(true);
    const { data, error } = await supabase.rpc('revision_comprobantes', { p_estados: ['CARGADO', 'REVISAR'] });
    aplicarRespuesta(data, error, keepSel);
  }

  // Carga inicial: la respuesta llega por promesa; si el componente se desmonta antes, se descarta.
  useEffect(() => {
    let vigente = true;
    supabase.rpc('revision_comprobantes', { p_estados: ['CARGADO', 'REVISAR'] }).then(({ data, error }) => {
      if (vigente) aplicarRespuesta(data, error);
    });
    return () => { vigente = false; };
  }, [supabase]);

  const visibles = comps.filter((c) => c.estado === tab);
  // Selección derivada: si la elegida ya no está en la pestaña, se muestra el primer comprobante visible.
  const selId = visibles.some((c) => c.id_comprobante === selIdElegido) ? selIdElegido : (visibles[0]?.id_comprobante ?? null);
  const sel = comps.find((c) => c.id_comprobante === selId) || null;

  // Al cambiar de comprobante, el formulario toma sus valores (ajuste de estado durante el render, sin efecto).
  if (formPara !== selId) {
    setFormPara(selId);
    if (sel) { setNota(sel.nota_revision || ''); setTipo(sel.tipo_comprobante || ''); setCtaCte(!!sel.imputa_cta_cte); setStock(!!sel.imputa_stock); setCosto((sel as Record<string, unknown>).imputa_costo !== false); setMsg(''); }
  }

  const sumaItems = sel ? sel.items.reduce((a, i) => a + Number(i.importe || 0), 0) : 0;
  const tolItems = sel ? Math.max(1, Math.abs(Number(sel.subtotal)) * 0.005) : 1;
  const okItems = sel ? Math.abs(sumaItems - Number(sel.subtotal)) <= tolItems : false;
  const sumaTot = sel ? Number(sel.subtotal) + Number(sel.total_iva) + Number(sel.total_percepciones) : 0;
  const okTotal = sel ? Math.abs(sumaTot - Number(sel.total_comprobante)) <= 1 : false;

  const esTransferencia = /transferencia|TRANSFERENCIA/i.test(tipo || sel?.tipo_comprobante || '');

  async function guardarTipo(v: string) {
    if (!sel || !v.trim() || v.trim().toUpperCase() === sel.tipo_comprobante) return;
    setBusy(true);
    try {
      const r = await fetch(`/api/admin/comprobantes/${sel.id_comprobante}/editar`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tipo_comprobante: v.trim().toUpperCase() }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error ?? `Error ${r.status}`);
      setTipo(v.trim().toUpperCase());
      setMsg('Tipo corregido.');
      await cargar();
    } catch (e) { setMsg(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }

  async function resolver(accion: 'APROBAR' | 'REVISAR') {
    if (!sel) return;
    // Aviso de impacto y alcance antes de aprobar con costo (solo a futuro: no toca comprobantes ni historial anteriores).
    if (accion === 'APROBAR' && costo && !esTransferencia) {
      setBusy(true); setMsg('');
      const { data: its, error: eIts } = await supabase.from('items_compra')
        .select('id_producto,precio_unitario,factor_unidad').eq('id_comprobante', sel.id_comprobante).not('id_producto', 'is', null);
      const ids = [...new Set((its ?? []).map((i) => i.id_producto as number))];
      const { data: prs } = ids.length ? await supabase.from('productos').select('id_producto,costo_base').in('id_producto', ids) : { data: [] };
      setBusy(false);
      if (eIts) { setMsg('Error: ' + eIts.message); return; }
      const xAct = new Map((prs ?? []).map((p) => [p.id_producto as number, Number(p.costo_base) || 0]));
      let sube = 0, baja = 0, igual = 0, nuevo = 0;
      for (const i of its ?? []) {
        const nuevoX = Math.round((Number(i.precio_unitario) / (Number(i.factor_unidad) || 1)) * 100) / 100;
        const act = xAct.get(i.id_producto as number) ?? 0;
        if (!(act > 0)) nuevo++; else if (nuevoX > act + 0.005) sube++; else if (nuevoX < act - 0.005) baja++; else igual++;
      }
      const ok = window.confirm(
        `Aprobar con "Aplica costos" actualiza el costo base (sin descuento ni IVA) de los productos de este comprobante.\n\n` +
        `Suben: ${sube} · Bajan: ${baja} · Sin cambio: ${igual} · Sin costo previo: ${nuevo}\n\n` +
        `Alcance: solo este comprobante y a futuro. No modifica comprobantes, renglones ni historial de costos anteriores.\n¿Aplicar?`);
      if (!ok) return;
    }
    setBusy(true); setMsg('');
    // Aprobar usa el proceso único (/confirmar): cuenta, stock, costos y auditoría, igual que el Detalle.
    const { error } = accion === 'APROBAR'
      ? await fetch(`/api/admin/comprobantes/${sel.id_comprobante}/confirmar`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          // Una transferencia es solo movimiento de cuenta: nunca aplica stock ni costo.
          body: JSON.stringify({ nota, cta_cte: ctaCte, stock: esTransferencia ? false : stock, aplicar_costos: esTransferencia ? false : costo }),
        }).then(async (r) => (r.ok ? { error: null } : { error: { message: ((await r.json().catch(() => ({}))) as { error?: string }).error ?? 'Error' } }))
      : await supabase.rpc('resolver_comprobante', {
          p_id: sel.id_comprobante, p_accion: accion, p_nota: nota, p_cta_cte: ctaCte,
          p_stock: esTransferencia ? false : stock, p_costo: esTransferencia ? false : costo,
        });
    setBusy(false);
    if (error) { setMsg('Error: ' + error.message); return; }
    setMsg(accion === 'APROBAR' ? 'Aprobado' : 'Guardado en revision');
    await cargar();
  }

  const cont = comps.filter((c) => c.estado === 'CARGADO').length;
  const rev = comps.filter((c) => c.estado === 'REVISAR').length;
  const tabStyle = (t: string): React.CSSProperties => ({
    border: '1px solid #d1d5db', padding: '8px 14px', cursor: 'pointer', borderRadius: 8, fontSize: 14,
    background: tab === t ? '#111827' : '#fff', color: tab === t ? '#fff' : '#111827',
  });
  const check = (ok: boolean): React.CSSProperties => ({ color: ok ? '#15803d' : '#b91c1c', fontWeight: 700 });
  const box: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 8, padding: '10px 14px', border: '1px solid #d1d5db', borderRadius: 8, background: '#fff', fontSize: 14, cursor: 'pointer' };

  return (
    <div style={{ padding: 16, maxWidth: 1400, margin: '0 auto' }}>
      <h1 style={{ fontSize: 22, fontWeight: 700, marginBottom: 12 }}>Revision de comprobantes</h1>
      <p style={{ margin: "0 0 12px" }}>
        <a href="/panel/ingreso/comprobantes" style={{ fontSize: 14, fontWeight: 600, textDecoration: "underline" }}>
          Ver todos los comprobantes (cuenta, stock y descuento)
        </a>
      </p>
      <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
        <button style={tabStyle('CARGADO')} onClick={() => setTab('CARGADO')}>Pendientes ({cont})</button>
        <button style={tabStyle('REVISAR')} onClick={() => setTab('REVISAR')}>En revision ({rev})</button>
      </div>
      {loading && <p>Cargando...</p>}
      {!loading && visibles.length === 0 && <p>No hay comprobantes en esta lista.</p>}
      <div style={{ display: 'flex', gap: 16, alignItems: 'flex-start', flexWrap: 'wrap' }}>
        <div style={{ width: 320, maxHeight: '80vh', overflowY: 'auto', border: '1px solid #e5e7eb', borderRadius: 8 }}>
          {visibles.map((c) => (
            <div key={c.id_comprobante} onClick={() => setSelId(c.id_comprobante)}
              style={{ padding: 10, borderBottom: '1px solid #e5e7eb', cursor: 'pointer', background: c.id_comprobante === selId ? '#dbeafe' : '#fff' }}>
              <div style={{ fontWeight: 600, fontSize: 14 }}>{c.proveedor || 'Sin proveedor'}</div>
              <div style={{ fontSize: 12, color: '#4b5563' }}>{c.tipo_comprobante} {c.numero_comprobante}</div>
              <div style={{ fontSize: 12, color: '#4b5563' }}>{c.fecha_comprobante} - {money(c.total_comprobante)}</div>
            </div>
          ))}
        </div>

        {sel && (
          <div style={{ flex: 1, minWidth: 340 }}>
            <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
              <div style={{ flex: '1 1 380px' }}>
                {sel.id_archivo_drive ? (
                  <iframe src={'https://drive.google.com/file/d/' + sel.id_archivo_drive + '/preview'} style={{ width: '100%', height: 560, border: '1px solid #d1d5db', borderRadius: 8 }} />
                ) : <p>Sin archivo asociado</p>}
              </div>
              <div style={{ flex: '1 1 420px' }}>
                <h2 style={{ fontSize: 18, fontWeight: 700 }}>{sel.proveedor || 'Sin proveedor'} {sel.proveedor_cuit ? '(' + sel.proveedor_cuit + ')' : ''}</h2>
                <p style={{ fontSize: 14, margin: '4px 0 10px' }}>{sel.tipo_comprobante} {sel.numero_comprobante} - {sel.fecha_comprobante}</p>
                <p style={{ margin: '0 0 10px' }}>
                  <a href={`/panel/ingreso/revision/${sel.id_comprobante}`} style={{ fontSize: 14, fontWeight: 600, textDecoration: 'underline' }}>
                    Abrir pantalla completa (editar datos, IVA, percepciones y costos)
                  </a>
                </p>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                  <thead>
                    <tr style={{ background: '#f3f4f6', textAlign: 'left' }}>
                      <th style={{ padding: 6 }}>Cod</th><th style={{ padding: 6 }}>Descripcion</th>
                      <th style={{ padding: 6, textAlign: 'right' }}>Cant</th><th style={{ padding: 6, textAlign: 'right' }}>Precio</th>
                      <th style={{ padding: 6, textAlign: 'right' }}>Dto%</th><th style={{ padding: 6, textAlign: 'right' }}>Importe</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sel.items.map((i) => (
                      <tr key={i.id_item} style={{ borderBottom: '1px solid #e5e7eb' }}>
                        <td style={{ padding: 6 }}>{i.codigo || ''}</td><td style={{ padding: 6 }}>{i.descripcion}</td>
                        <td style={{ padding: 6, textAlign: 'right' }}>{num(i.cantidad)}</td><td style={{ padding: 6, textAlign: 'right' }}>{num(i.precio)}</td>
                        <td style={{ padding: 6, textAlign: 'right' }}>{num(i.dto)}</td><td style={{ padding: 6, textAlign: 'right' }}>{num(i.importe)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div style={{ marginTop: 10, fontSize: 14, lineHeight: 1.7 }}>
                  <div>Suma de items: {money(sumaItems)} / Subtotal: {money(sel.subtotal)} <span style={check(okItems)}>{okItems ? 'CUADRA' : 'NO CUADRA'}</span></div>
                  <div>Subtotal + IVA + percepciones: {money(sumaTot)} / Total: {money(sel.total_comprobante)} <span style={check(okTotal)}>{okTotal ? 'CUADRA' : 'NO CUADRA'}</span></div>
                </div>

                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 14, alignItems: 'center' }}>
                  <label style={{ ...box, cursor: 'default' }}>
                    Tipo:
                    <input value={tipo} onChange={(e) => setTipo(e.target.value)} onBlur={(e) => guardarTipo(e.target.value)} disabled={busy}
                      title="Corregí el tipo si el OCR se equivocó (ej: transferencia marcada como factura)"
                      style={{ border: 'none', outline: 'none', background: 'transparent', width: 150, fontSize: 14, fontWeight: 600 }} />
                  </label>
                  <label style={box}><input type="checkbox" checked={ctaCte} onChange={(e) => setCtaCte(e.target.checked)} /> Suma a cuenta corriente</label>
                  <label style={box}><input type="checkbox" checked={stock} onChange={(e) => setStock(e.target.checked)} disabled={esTransferencia} /> Suma a stock</label>
                  <label style={box} title="Al aprobar, los costos de este comprobante se aplican a los productos (misma regla que Costos desde comprobantes)"><input type="checkbox" checked={costo} onChange={(e) => setCosto(e.target.checked)} disabled={esTransferencia} /> Aplica costos</label>
                  {esTransferencia && <span style={{ fontSize: 13, color: '#b45309', fontWeight: 600 }}>Transferencia: solo cuenta corriente (sin stock ni costos)</span>}
                </div>

                <textarea value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Nota (opcional): pagos a mano, faltantes, devoluciones..."
                  style={{ width: '100%', minHeight: 70, marginTop: 12, padding: 8, border: '1px solid #9ca3af', borderRadius: 8, fontSize: 14, background: '#fff' }} />
                <div style={{ display: 'flex', gap: 10, marginTop: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                  <button style={btn} disabled={busy} onClick={() => resolver('APROBAR')}>Aprobar</button>
                  <button style={btn2} disabled={busy} onClick={() => resolver('REVISAR')}>Dejar en revision</button>
                  {msg && <span style={{ fontSize: 14 }}>{msg}</span>}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}