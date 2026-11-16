import { redirect } from 'next/navigation';
import CostosComprobantes from '@/components/admin/CostosComprobantes';
import { usuarioActual } from '@/lib/supabase/server';

export const metadata = { title: 'Costos desde comprobantes | De Todo Un Poquito' };

export default async function Page() {
  const { rol } = await usuarioActual();
  if (rol !== 'administrador') redirect('/panel');
  return <CostosComprobantes />;
}
