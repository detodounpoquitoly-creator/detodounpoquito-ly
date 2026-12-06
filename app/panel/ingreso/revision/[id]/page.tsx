import { redirect } from "next/navigation";

// La revisión del comprobante ahora vive en la pantalla de tres paneles.
// Se mantiene la ruta vieja como redirección para los enlaces guardados.
export const metadata = { title: "Comprobante | De Todo Un Poquito" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(`/panel/ingreso/comprobantes/${id}`);
}
