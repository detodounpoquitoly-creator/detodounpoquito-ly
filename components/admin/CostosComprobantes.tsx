'use client';

import { useEffect, useMemo, useState } from 'react';
import { supabaseBrowser } from '@/lib/supabase/client';

type Fila = {
  id_producto: number; nombre: string; proveedor: string; numero_comprobante: string; fecha_comprobante: string;
  costo_comprobante: number; costo_actual: number;
  // El costo del producto viene en dos sabores: X (costo_base, sin descuento) y el efectivo
  // X·(1−D%), que es contra lo que se compara el neto del comprobante.
  costo_base?: number; descuento_pct?: number; costo_actual_efectivo?: number;
};

const money = (n: number) => new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS' }).format(Number(n) || 0);
const btn: React.CSSProperties = { border: '1px solid #1d4ed8', background: '#2563eb', color: '#fff', padding: '10px 16px', borderRadius: 8, cursor: 'pointer', fontSize: 14, fontWeight: 600 };

export default function CostosComprobantes() {
  const supabase = useMemo(() => supabaseBrowser(), []);
  const [filas, setFilas] = useState<Fila[]>([]);
  const [sel, setSel] = useState<Set<number>>(new Set());
  const [soloCambios, setSoloCambios] = useState(true);
  const [q, setQ] = useState('');
  const [proveedor, setProveedor] = useState('');
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  // Base de comparación: el costo efectivo del producto (X·(1−D%)) contra el neto del renglón.
  const base = (f: Fila) => (Number.isFinite(f.costo_actual_efectivo) ? (f.costo_actual_efectivo as number) : f.costo_actual) || 0;
  const pct = (f: Fila) => (base(f) > 0 ? (f.costo_comprobante / base(f) - 1) * 100 : null);
  const sospechosa = (f: Fila) => { const p = pct(f); return p !== null && Math.abs(p) > 50; };
  const cambia = (f: Fila) => { const p = pct(f); return p === null || Math.abs(p) > 0.5; };
  // Ly: la función aplicar_costos_comprobantes SOLO aplica costos que suben (o si el actual es 0).
  // Las bajas requieren decisión (regla del sistema): no van en el tilde automático ni se aplican acá.
  const esSubida = (f: Fila) => f.costo_comprobante > base(f) + 0.005 || !(base(f) > 0);
  const esBaja = (f: Fila) => base(f) > 0 && f.costo_comprobante < base(f) - 0.005;

  // Consulta sin tocar estado; el resultado se aplica después (en el montaje, dentro de una promesa).
  function pedirCostos() {
    return supabase.from('v_costos_comprobante').select('*').order('nombre');
  }
  function aplicarCostos({ data, error }: Awaited<ReturnType<typeof pedirCostos>>) {
    if (error) { setMsg('Error: ' + error.message); return; }
    const lista = ((data || []) as Record<string, unknown>[]).map((x) => ({
      ...x,
      costo_comprobante: Number(x.costo_comprobante),
      costo_actual: Number(x.costo_actual),
      costo_base: Number(x.costo_base ?? x.costo_actual),
      descuento_pct: Number(x.descuento_pct ?? 0),
      costo_actual_efectivo: Number(x.costo_actual_efectivo ?? x.costo_actual),
    })) as Fila[];
    setFilas(lista);
    setSel(new Set(lista.filter((f) => cambia(f) && !sospechosa(f)).map((f) => f.id_producto)));
  }
  async function cargar() { aplicarCostos(await pedirCostos()); }
  useEffect(() => {
    let vigente = true;
    pedirCostos().then((r) => { if (vigente) aplicarCostos(r); });
    return () => { vigente = false; };
  }, []);

  const visibles = filas.filter((f) =>
    (!soloCambios || cambia(f)) &&
    (!q.trim() || f.nombre.toLowerCase().includes(q.trim().toLowerCase())) &&
    (!proveedor || f.proveedor === proveedor) &&
    (!desde || f.fecha_comprobante >= desde) &&
    (!hasta || f.fecha_comprobante <= hasta)
  );
  // Lo que se carga es sólo lo tildado y visible: el filtro acota de verdad lo que se aplica.
  const selVisibles = visibles.filter((f) => sel.has(f.id_producto));
  const proveedores = useMemo(() => Array.from(new Set(filas.map((f) => f.proveedor))).sort((a, b) => a.localeCompare(b, 'es')), [filas]);

  function tildarVisibles(tildar: boolean) {
    setSel((s) => {
      const n = new Set(s);
      for (const f of visibles) { if (tildar) n.add(f.id_producto); else n.delete(f.id_producto); }
      return n;
    });
  }

  function toggle(id: number) {
    setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  }

  async function aplicar() {
    // Ly: se pueden tildar TODOS los renglones con diferencia (bajas incluidas): ella ya sabe
    // de dónde vienen. La base aplica lo que puede (subidas y costos en 0) y avisa el resto.
    const ids = selVisibles.map((f) => f.id_producto);
    const bajasTildadas = selVisibles.filter((f) => esBaja(f)).length;
    if (ids.length === 0) { setMsg('No hay productos tildados en el filtro actual.'); return; }
    if (!window.confirm(`Se va a cargar el costo del comprobante en ${ids.length} productos. ¿Seguir?`)) return;
    setBusy(true); setMsg('');
    const { data, error } = await supabase.rpc('aplicar_costos_comprobantes', { p_productos: ids });
    setBusy(false);
    if (error) { setMsg('Error: ' + error.message); return; }
    setMsg(`Costos actualizados: ${data} de ${ids.length} seleccionados.` + (bajasTildadas ? ` Se omitieron ${bajasTildadas} bajas (requieren decisión).` : '') + (data === 0 ? ' Si ya estaban actualizados, no hay cambios que aplicar.' : ''));
    cargar();
  }

  return (
    <div style={{ maxWidth: 1000, margin: '0 auto', padding: 24, fontFamily: 'system-ui, sans-serif' }}>
      <h1 style={{ fontSize: 22, fontWeight: 700 }}>Costos desde comprobantes</h1>
      <p style={{ color: '#4b5563', margin: '8px 0 12px' }}>
        Compara el costo actual de cada producto con el del último comprobante aprobado y vinculado (neto, sin IVA, con descuentos).
        <b>X (base)</b> es el costo sin descuento; <b>Costo actual</b> es X con el descuento del producto aplicado (X·(1−D%)), que es
        contra lo que se compara el neto del renglón. Las diferencias de más del 50% quedan sin tildar para que las revises.
        Cada cambio queda en el historial de costos.
      </p>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', margin: '12px 0' }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar producto…" style={{ flex: 1, minWidth: 220, padding: 8, border: '1px solid #9ca3af', borderRadius: 6 }} />
        <select value={proveedor} onChange={(e) => setProveedor(e.target.value)} style={{ padding: 8, border: '1px solid #9ca3af', borderRadius: 6 }}>
          <option value="">Todos los proveedores</option>
          {proveedores.map((p) => <option key={p} value={p}>{p}</option>)}
        </select>
        <label style={{ fontSize: 14 }}>Desde <input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} style={{ padding: 7, border: '1px solid #9ca3af', borderRadius: 6 }} /></label>
        <label style={{ fontSize: 14 }}>Hasta <input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} style={{ padding: 7, border: '1px solid #9ca3af', borderRadius: 6 }} /></label>
        <label style={{ fontSize: 14 }}><input type="checkbox" checked={soloCambios} onChange={(e) => setSoloCambios(e.target.checked)} /> Solo con cambios</label>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', margin: '0 0 12px' }}>
        <span style={{ fontSize: 13, color: '#4b5563' }}>{visibles.length} en pantalla · {selVisibles.length} tildados</span>
        <button onClick={() => tildarVisibles(true)} style={{ ...btn, background: '#fff', color: '#1d4ed8' }}>Tildar los {visibles.length}</button>
        <button onClick={() => tildarVisibles(false)} style={{ ...btn, background: '#fff', color: '#1d4ed8' }}>Destildar</button>
        {(desde || hasta || proveedor || q) ? <button onClick={() => { setQ(''); setProveedor(''); setDesde(''); setHasta(''); }} style={{ ...btn, background: '#fff', color: '#1d4ed8' }}>Limpiar filtros</button> : null}
        <button style={{ ...btn, marginLeft: 'auto' }} disabled={busy} onClick={aplicar}>Cargar costos ({selVisibles.length})</button>
      </div>
      {sel.size > selVisibles.length && (
        <p style={{ color: '#92400e', fontSize: 13, margin: '0 0 8px' }}>
          Hay {sel.size - selVisibles.length} tildados fuera del filtro: no se van a cargar.
        </p>
      )}
      {msg && <p style={{ color: msg.startsWith('Error') ? '#b91c1c' : '#047857', fontWeight: 600 }}>{msg}</p>}
      <p style={{ color: '#6b7280', fontSize: 13, margin: '0 0 8px' }}>
        Se tildan <b>todos</b> los renglones con diferencia (incluidos los que no tienen costo). La base aplica las subidas y los costos vacíos; las <b>bajas</b> requieren decisión y quedan marcadas como tal.
      </p>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
        <thead>
          <tr style={{ textAlign: 'left', borderBottom: '2px solid #d1d5db' }}>
            <th style={{ padding: 6 }}></th><th style={{ padding: 6 }}>Producto</th><th style={{ padding: 6 }}>Comprobante</th>
            <th style={{ padding: 6, textAlign: 'right' }}>X (base)</th><th style={{ padding: 6, textAlign: 'right' }}>Desc %</th>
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
                <td style={{ padding: 6, textAlign: 'right', color: '#6b7280' }}>{money(f.costo_base ?? f.costo_actual)}</td>
                <td style={{ padding: 6, textAlign: 'right', color: '#6b7280' }}>{(f.descuento_pct ?? 0) > 0 ? `${f.descuento_pct} %` : '—'}</td>
                <td style={{ padding: 6, textAlign: 'right' }}>{base(f) > 0 ? money(base(f)) : 'sin costo'}</td>
                <td style={{ padding: 6, textAlign: 'right', fontWeight: 600 }}>{money(f.costo_comprobante)}</td>
                <td style={{ padding: 6, textAlign: 'right', color: p === null ? '#6b7280' : p > 0 ? '#b91c1c' : '#047857' }}>
                  {p === null ? 'nuevo' : `${p > 0 ? '+' : ''}${p.toFixed(1)}%`}
                  {esBaja(f) ? <span style={{ display: 'block', fontSize: 11, color: '#92400e' }}>baja · requiere decisión</span> : null}
                </td>
              </tr>
            );
          })}
          {visibles.length === 0 && <tr><td colSpan={8} style={{ padding: 12, color: '#6b7280' }}>No hay productos para mostrar.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}