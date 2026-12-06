'use client';

import { useEffect, useMemo, useState } from 'react';
import { supabaseBrowser } from '@/lib/supabase/client';

type Prod = { id_producto: number; nombre: string; marca: string | null; stock_actual: number; stock_confirmado_at: string | null; es_fraccion: boolean };

const btn: React.CSSProperties = { border: '1px solid #171717', background: '#171717', color: '#fff', padding: '6px 12px', borderRadius: 6, cursor: 'pointer', fontSize: 13, fontWeight: 600 };

export default function ConfirmarStock() {
  const supabase = useMemo(() => supabaseBrowser(), []);
  const [q, setQ] = useState('');
  const [soloPend, setSoloPend] = useState(true);
  const [prods, setProds] = useState<Prod[]>([]);
  const [pend, setPend] = useState<number | null>(null);
  const [vals, setVals] = useState<Record<number, string>>({});
  const [msg, setMsg] = useState('');

  async function buscar() {
    let query = supabase.from('productos').select('id_producto, nombre, marca, stock_actual, stock_confirmado_at, es_fraccion').order('nombre').limit(40);
    if (q.trim()) query = query.ilike('nombre', `%${q.trim()}%`);
    if (soloPend) query = query.is('stock_confirmado_at', null);
    const { data, error } = await query;
    if (error) { setMsg('Error: ' + error.message); return; }
    setProds((data || []) as Prod[]);
    const c = await supabase.from('productos').select('id_producto', { count: 'exact', head: true }).is('stock_confirmado_at', null);
    setPend(c.count ?? null);
  }
  useEffect(() => { const t = setTimeout(buscar, 300); return () => clearTimeout(t); }, [q, soloPend]);

  async function confirmar(p: Prod) {
    const v = (vals[p.id_producto] ?? '').replace(',', '.');
    if (v === '' || isNaN(Number(v))) { setMsg('Ingresá la cantidad real contada.'); return; }
    const { error } = await supabase.rpc('confirmar_stock_real', { p_id_producto: p.id_producto, p_cantidad: Number(v), p_nota: 'Conteo real' });
    if (error) { setMsg('Error: ' + error.message); return; }
    setMsg(`Confirmado: ${p.nombre} = ${v}`);
    setVals((s) => ({ ...s, [p.id_producto]: '' }));
    buscar();
  }

  return (
    <div style={{ maxWidth: 820, margin: '0 auto', padding: 24, fontFamily: 'system-ui, sans-serif' }}>
      <h1 style={{ fontSize: 22, fontWeight: 700 }}>Confirmar stock real</h1>
      <p style={{ color: '#4b5563', margin: '8px 0 12px' }}>
        Contá el producto y cargá lo que hay de verdad. Desde ese momento el stock se empieza a contabilizar (los ingresos suman). Mientras no se confirme, los ingresos quedan en espera y el stock no se toca.
      </p>
      {pend !== null && <p style={{ fontWeight: 600 }}>Productos sin confirmar: {pend}</p>}
      <div style={{ display: 'flex', gap: 12, margin: '12px 0', alignItems: 'center' }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar producto…" style={{ flex: 1, padding: 8, border: '1px solid #9ca3af', borderRadius: 6 }} />
        <label style={{ fontSize: 14 }}><input type="checkbox" checked={soloPend} onChange={(e) => setSoloPend(e.target.checked)} /> Solo sin confirmar</label>
      </div>
      {msg && <p style={{ color: msg.startsWith('Error') ? '#171717' : '#525252', fontWeight: 600 }}>{msg}</p>}
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
        <thead><tr style={{ textAlign: 'left', borderBottom: '2px solid #d1d5db' }}><th style={{ padding: 6 }}>Producto</th><th style={{ padding: 6 }}>Sistema</th><th style={{ padding: 6 }}>Real contado</th><th /></tr></thead>
        <tbody>
          {prods.map((p) => (
            <tr key={p.id_producto} style={{ borderBottom: '1px solid #e5e7eb' }}>
              <td style={{ padding: 6 }}>{p.nombre}{p.marca ? ` · ${p.marca}` : ''}{p.stock_confirmado_at && <span style={{ color: '#525252' }}> ✓</span>}</td>
              <td style={{ padding: 6 }}>{p.stock_actual}</td>
              <td style={{ padding: 6 }}><input value={vals[p.id_producto] ?? ''} onChange={(e) => setVals((s) => ({ ...s, [p.id_producto]: e.target.value }))} inputMode="decimal" style={{ width: 90, padding: 6, border: '1px solid #9ca3af', borderRadius: 6 }} /></td>
              <td style={{ padding: 6 }}><button style={btn} onClick={() => confirmar(p)}>Confirmar</button></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}