import { redirect } from 'next/navigation';
import RevisionComprobantes from '@/components/admin/RevisionComprobantes';
import { usuarioActual } from '@/lib/supabase/server';

export const metadata = { title: 'Revisión de comprobantes | De Todo Un Poquito' };

// Misma pantalla que estaba en /admin/ingreso/revision, ahora dentro del panel.
// Fase 3: agregar descuento, IVA, percepciones y retenciones por renglón.
export default async function Page() {
  const { rol } = await usuarioActual();
  if (rol !== 'administrador') redirect('/panel');
  return <RevisionComprobantes />;
}
