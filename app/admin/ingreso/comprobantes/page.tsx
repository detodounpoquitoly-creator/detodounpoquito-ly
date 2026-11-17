import { redirect } from 'next/navigation';

// Se movió al panel: /panel/compras
export default function Page() {
  redirect('/panel/compras');
}
