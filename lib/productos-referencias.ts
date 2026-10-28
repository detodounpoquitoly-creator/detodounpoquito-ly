import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/supabase/schema/database.types';

// Qué impide borrar físicamente un producto (rutas /api/admin/productos/eliminar y eliminar-duplicado).
// - stock: historial de stock (stock ≠ 0, movimientos, ajustes o ingresos en espera). Se desactiva en su lugar.
// - otras: referencias que la base no deja borrar (ventas, alias, historial de costos, alertas, propuestas, fraccionados).
// - compras: ítems de compra (eliminar-duplicado los pasa al gemelo; un borrado común no tiene a dónde pasarlos).
// precios, ofertas e historial_precios se borran en cascada.
type Sb = SupabaseClient<Database>;
type Tabla = 'movimientos_stock' | 'ajustes_stock' | 'ingresos_sin_confirmar' | 'items_venta' | 'alias_producto_proveedor'
  | 'historial_costos' | 'alertas_stock' | 'propuestas_compra' | 'items_compra';
const TABLAS: Tabla[] = ['movimientos_stock', 'ajustes_stock', 'ingresos_sin_confirmar', 'items_venta', 'alias_producto_proveedor',
  'historial_costos', 'alertas_stock', 'propuestas_compra', 'items_compra'];

// ingresos_sin_confirmar tiene RLS sin políticas (solo la leen funciones SECURITY DEFINER): se cuenta con la clave de
// servicio (admin), ya verificado que quien llama es administrador. El resto con la sesión (sb).
export async function referenciasProducto(sb: Sb, admin: Sb, p: { id_producto: number; stock_actual: number | string }) {
  const id = p.id_producto;
  const contar = async (t: Tabla) => {
    const r = await (t === 'ingresos_sin_confirmar' ? admin : sb).from(t).select('*', { count: 'exact', head: true }).eq('id_producto', id);
    if (r.error) throw new Error(`${t}: ${r.error.message}`);
    return r.count ?? 0;
  };
  const valores = await Promise.all(TABLAS.map(contar));
  const n = Object.fromEntries(TABLAS.map((t, i) => [t, valores[i]])) as Record<Tabla, number>;
  const h = await sb.from('productos').select('*', { count: 'exact', head: true }).eq('id_producto_padre', id);
  if (h.error) throw new Error(h.error.message);
  const hijos = h.count ?? 0;

  const stock = [
    Number(p.stock_actual) !== 0 && `stock actual ${p.stock_actual}`,
    n.movimientos_stock && `${n.movimientos_stock} movimientos de stock`,
    n.ajustes_stock && `${n.ajustes_stock} ajustes de stock`,
    n.ingresos_sin_confirmar && `${n.ingresos_sin_confirmar} ingresos sin confirmar`,
  ].filter(Boolean) as string[];
  const otras = [
    n.items_venta && `${n.items_venta} ventas`, n.alias_producto_proveedor && `${n.alias_producto_proveedor} alias de proveedor`,
    n.historial_costos && `${n.historial_costos} cambios de costo`, n.alertas_stock && 'una alerta de stock',
    n.propuestas_compra && `${n.propuestas_compra} propuestas de compra`, hijos && `${hijos} productos fraccionados`,
  ].filter(Boolean) as string[];
  return { stock, otras, compras: n.items_compra };
}
