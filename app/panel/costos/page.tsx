import { redirect } from 'next/navigation';

// Se unificó en Costos desde comprobantes (/panel/ingreso/costos): esta pantalla
// quedó sin uso y se conserva la ruta para enlaces viejos.
export default function Page() {
  redirect('/panel/ingreso/costos');
}
