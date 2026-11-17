import { redirect } from 'next/navigation';

// Se movió al panel: /panel/ingreso/revision (misma pantalla, con barra lateral y menú).
export default function Page() {
  redirect('/panel/ingreso/revision');
}
