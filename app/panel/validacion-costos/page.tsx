import { redirect } from 'next/navigation';

// Se unificó en Costos desde comprobantes (/panel/ingreso/costos): la validación
// por RPC (validar_todos_costos) está rota y esta pantalla quedó sin uso.
export default function Page() {
  redirect('/panel/ingreso/costos');
}
