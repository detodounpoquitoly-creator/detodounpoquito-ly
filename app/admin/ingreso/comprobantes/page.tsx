import { Metadata } from 'next';
import ComprobantesAdmin from '@/components/admin/ComprobantesAdmin';
import { supabaseServer } from '@/lib/supabase/server';

export const metadata: Metadata = {
  title: 'Comprobantes | DTup',
};

export default async function Page() {
  const supabase = await supabaseServer();

  const { data: comprobantes } = await supabase
    .from('comprobantes_compra')
    .select(`
      *,
      proveedor:id_proveedor(razon_social, cuit),
      items_compra(*)
    `)
    .order('fecha_comprobante', { ascending: false });

  return <ComprobantesAdmin initialData={comprobantes || []} />;
}
