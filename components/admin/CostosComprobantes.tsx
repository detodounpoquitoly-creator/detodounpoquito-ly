'use client';

import { useEffect, useMemo, useState } from 'react';
import { supabaseBrowser } from '@/lib/supabase/client';

type Fila = {
  id_producto: number; nombre: string; proveedor: string; numero_comprobante: string; fecha_comprobante: string;
  costo_comprobante: number; costo_actual: number;
};

const money = (n: number) => new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS' }).format(Number(n) || 0);
const btn: React.CSSProperties = { border: '1px solid #1d4ed8', background: '#2563eb', color: '#fff', padding: '10px 16px', borderRadius: 8, cursor: 'pointer', fontSize: 14, fontWeight: 600 };

export default function CostosComprobantes() {
  const supabase = useMemo(() => supabaseBrowser(), []);
  const [filas, setFilas] = useState<Fila[]>([]);
  const [sel, setSel] = useState<Set<number>>(new Set());
  const [soloCambios, setSoloCambios] = useState(true);
  const [q, setQ] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const pct = (f: Fila) => (f.costo_actual > 0 ? (f.costo_comprobante / f.costo_actual - 1) * 100 : null);
  const sospechosa = (f: Fila) => { const p = pct(f); return p !== null && Math.abs(p) > 50; };
  const cambia = (f: Fila) => { const p = pct(f); return p === null || Math.abs(p) > 0.5; };

  // Consulta sin tocar estado; el resultado se aplica después (en el montaje, dentro de una promesa).
  function pedirCostos() {
    return supabase.from('v_costos_comprobante').select('*').order('nombre');
  }
  function aplicarCostos({ data, error }: Awaited<ReturnType<typeof pedirCostos>>) {
    if (error) { setMsg('Error: ' + error.message); return; }
    const lista = ((data || []) as Record<string, unknown>[]).map((x) => ({ ...x, costo_comprobante: Number(x.costo_comprobante), costo_actual: Number(x.costo_actual) })) as Fila[];
    setFilas(lista);
    setSel(new Set(lista.filter((f) => cambia(f) && !sospechosa(f)).map((f) => f.id_producto)));
  }
  async function cargar() { aplicarCostos(await pedirCostos()); }
  useEffect(() => {
    let vigente = true;
    pedirCostos().then((r) => { if (vigente) aplicarCostos(r); });
    return () => { vigente = false; };
  }, []);

  const visibles = filas.filter((f) => (!soloCambios || cambia(f)) && (!q.trim() || f.nombre.toLowerCase().includes(q.trim().toLowerCase())));

  function toggle(id: number) {
    setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  }

  async function aplicar() {
    const ids = Array.from(sel);
    if (ids.length === 0) { setMsg('No hay productos seleccionados.'); return; }
    if (!window.confirm(`Se va a cargar el costo del comprobante en ${ids.length} productos. ¿Seguir?`)) return;
    setBusy(true); setMsg('');
    const { data, error } = await supabase.rpc('aplicar_costos_comprobantes', { p_productos: ids });
    setBusy(false);
    if (error) { setMsg('Error: ' + error.message); return; }
    setMsg(`Costos actualizados: ${data}`);
    cargar();
  }

  return (
    <div style={{ maxWidth: 1000, margin: '0 auto', padding: 24, fontFamily: 'system-ui, sans-serif' }}>
      <h1 style={{ fontSize: 22, fontWeight: 700 }}>Costos desde comprobantes</h1>
      <p style={{ color: '#4b5563', margin: '8px 0 12px' }}>
        Compara el costo actual de cada producto con el del último comprobante aprobado y vinculado (neto, sin IVA, con descuentos). Las diferencias de más del 50% quedan sin tildar para que las revises. Cada cambio queda en el historial de costos.
      </p>
      <div style={{ display: 'flex', gap: 12, alignItems: 'center', margin: '12px 0' }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar producto…" style={{ flex: 1, padding: 8, border: '1px solid #9ca3af', borderRadius: 6 }} />
        <label style={{ fontSize: 14 }}><input type="checkbox" checked={soloCambios} onChange={(e) => setSoloCambios(e.target.checked)} /> Solo con cambios</label>
        <button style={btn} disabled={busy} onClick={aplicar}>Cargar costos ({sel.size})</button>
      </div>
      {msg && <p style={{ color: msg.startsWith('Error') ? '#b91c1c' : '#047857', fontWeight: 600 }}>{msg}</p>}
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
        <thead>
          <tr style={{ textAlign: 'left', borderBottom: '2px solid #d1d5db' }}>
            <th style={{ padding: 6 }}></th><th style={{ padding: 6 }}>Producto</th><th style={{ padding: 6 }}>Comprobante</th>
            <th style={{ padding: 6, textAlign: 'right' }}>Costo actual</th><th style={{ padding: 6, textAlign: 'right' }}>Costo comprobante</th><th style={{ padding: 6, textAlign: 'right' }}>Dif.</th>
          </tr>
        </thead>
        <tbody>
          {visibles.map((f) => {
            const p = pct(f);
            return (
              <tr key={f.id_producto} style={{ borderBottom: '1px solid #e5e7eb', background: sospechosa(f) ? '#fef2f2' : undefined }}>
                <td style={{ padding: 6 }}><input type="checkbox" checked={sel.has(f.id_producto)} onChange={() => toggle(f.id_producto)} /></td>
                <td style={{ padding: 6 }}>{f.nombre}</td>
                <td style={{ padding: 6, color: '#6b7280' }}>{f.proveedor} · {f.numero_comprobante} · {f.fecha_comprobante}</td>
                <td style={{ padding: 6, textAlign: 'right' }}>{f.costo_actual > 0 ? money(f.costo_actual) : 'sin costo'}</td>
                <td style={{ padding: 6, textAlign: 'right', fontWeight: 600 }}>{money(f.costo_comprobante)}</td>
                <td style={{ padding: 6, textAlign: 'right', color: p === null ? '#6b7280' : p > 0 ? '#b91c1c' : '#047857' }}>{p === null ? 'nuevo' : `${p > 0 ? '+' : ''}${p.toFixed(1)}%`}</td>
              </tr>
            );
          })}
          {visibles.length === 0 && <tr><td colSpan={6} style={{ padding: 12, color: '#6b7280' }}>No hay productos para mostrar.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}