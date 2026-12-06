'use client';

import { useEffect, useMemo, useState } from 'react';
import { supabaseBrowser } from '@/lib/supabase/client';

type Res = { simulacion: boolean; comprobantes: number; ya_estaban: number; deuda_neta: number };
type Cuenta = { id_proveedor: number; saldo_deuda: number };

const money = (n: number) => new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS' }).format(Number(n) || 0);
const btn: React.CSSProperties = { border: '1px solid #171717', background: '#171717', color: '#fff', padding: '10px 16px', borderRadius: 8, cursor: 'pointer', fontSize: 14, fontWeight: 600 };
const btn2: React.CSSProperties = { border: '1px solid #9ca3af', background: '#fff', color: '#111827', padding: '10px 16px', borderRadius: 8, cursor: 'pointer', fontSize: 14, fontWeight: 600 };

export default function AplicarCuentaCorriente() {
  const supabase = useMemo(() => supabaseBrowser(), []);
  const [res, setRes] = useState<Res | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [cuentas, setCuentas] = useState<Cuenta[]>([]);
  const [nombres, setNombres] = useState<Record<number, string>>({});

  // Consulta sin tocar estado; el resultado se aplica después (en el montaje, dentro de una promesa).
  function pedirSaldos() {
    return Promise.all([
      supabase.from('cuentas_proveedor').select('id_proveedor, saldo_deuda').order('saldo_deuda', { ascending: false }),
      supabase.from('proveedores').select('id_proveedor, razon_social'),
    ]);
  }
  function aplicarSaldos([c, p]: Awaited<ReturnType<typeof pedirSaldos>>) {
    setCuentas((c.data || []) as Cuenta[]);
    const m: Record<number, string> = {};
    (p.data || []).forEach((x: { id_proveedor: number; razon_social: string }) => { m[x.id_proveedor] = x.razon_social; });
    setNombres(m);
  }
  async function cargarSaldos() { aplicarSaldos(await pedirSaldos()); }
  useEffect(() => {
    let vigente = true;
    pedirSaldos().then((r) => { if (vigente) aplicarSaldos(r); });
    return () => { vigente = false; };
  }, []);

  async function correr(simular: boolean) {
    if (!simular && !window.confirm('Se van a escribir los movimientos en la cuenta corriente de los proveedores. ¿Aplicar?')) return;
    setBusy(true); setMsg('');
    const { data, error } = await supabase.rpc('aplicar_cta_cte', { p_simular: simular });
    setBusy(false);
    if (error) { setMsg('Error: ' + error.message); return; }
    setRes(data as Res);
    if (!simular) { setMsg('Aplicado.'); cargarSaldos(); }
  }

  return (
    <div style={{ maxWidth: 820, margin: '0 auto', padding: 24, fontFamily: 'system-ui, sans-serif' }}>
      <h1 style={{ fontSize: 22, fontWeight: 700 }}>Aplicar a cuenta corriente</h1>
      <p style={{ color: '#4b5563', margin: '8px 0 16px' }}>
        Suma a la deuda de cada proveedor los comprobantes aprobados con &quot;Suma a cuenta corriente&quot; (las notas de crédito restan). Una sola vez por comprobante. No toca el stock.
      </p>
      <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
        <button style={btn2} disabled={busy} onClick={() => correr(true)}>Simular</button>
        <button style={btn} disabled={busy || !res || !res.simulacion || res.comprobantes + res.ya_estaban === 0} onClick={() => correr(false)}>Aplicar de verdad</button>
      </div>
      {msg && <p style={{ color: msg.startsWith('Error') ? '#171717' : '#525252', fontWeight: 600 }}>{msg}</p>}
      {res && (
        <div style={{ border: '1px solid #d1d5db', borderRadius: 8, padding: 16, marginBottom: 20, background: '#f9fafb' }}>
          <b>{res.simulacion ? 'Simulación' : 'Resultado'}</b>
          <div>Comprobantes a sumar: {res.comprobantes}</div>
          <div>Ya estaban cargados (solo se marcan): {res.ya_estaban}</div>
          <div>Deuda neta que se agrega: {money(res.deuda_neta)}</div>
        </div>
      )}
      <h2 style={{ fontSize: 16, fontWeight: 700, margin: '16px 0 8px' }}>Saldo actual por proveedor</h2>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
        <tbody>
          {cuentas.map((c) => (
            <tr key={c.id_proveedor} style={{ borderBottom: '1px solid #e5e7eb' }}>
              <td style={{ padding: 6 }}>{nombres[c.id_proveedor] || c.id_proveedor}</td>
              <td style={{ padding: 6, textAlign: 'right' }}>{money(c.saldo_deuda)}</td>
            </tr>
          ))}
          {cuentas.length === 0 && <tr><td style={{ padding: 6, color: '#737373' }}>Todavía no hay saldos.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}