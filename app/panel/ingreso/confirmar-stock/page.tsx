import { redirect } from 'next/navigation';
import ConfirmarStock from '@/components/admin/ConfirmarStock';
import { usuarioActual } from '@/lib/supabase/server';

export const metadata = { title: 'Confirmar stock real | De Todo Un Poquito' };

export default async function Page() {
  const { rol } = await usuarioActual();
  if (rol !== 'administrador') redirect('/panel');
  return <ConfirmarStock />;
}
