import { redirect } from 'next/navigation';

// Se unificó con Stock rápido, que hace lo mismo (misma RPC confirmar_stock_real)
// y además tiene permisos, imágenes y filtro por proveedor.
export default function Page() {
  redirect('/panel/stock-rapido');
}
