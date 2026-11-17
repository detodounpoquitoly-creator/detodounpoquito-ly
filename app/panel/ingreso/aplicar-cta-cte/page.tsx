import { redirect } from 'next/navigation';
import AplicarCuentaCorriente from '@/components/admin/AplicarCuentaCorriente';
import { usuarioActual } from '@/lib/supabase/server';

export const metadata = { title: 'Aplicar a cuenta corriente | De Todo Un Poquito' };

// Misma pantalla que estaba en /admin/ingreso/aplicar-cta-cte, ahora dentro del panel.
export default async function Page() {
  const { rol } = await usuarioActual();
  if (rol !== 'administrador') redirect('/panel');
  return <AplicarCuentaCorriente />;
}
