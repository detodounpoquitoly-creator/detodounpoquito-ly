import Link from "next/link";
import { redirect } from "next/navigation";
import { usuarioActual } from "@/lib/supabase/server";
import ListaComprobantes from "./lista-comprobantes";

export const metadata = { title: "Comprobantes | De Todo Un Poquito" };

export default async function Page() {
  const { rol } = await usuarioActual();
  if (rol !== "administrador") redirect("/panel");
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-bold">Comprobantes</h1>
        <Link href="/panel/ingreso/revision" className="text-sm underline">← Revisión</Link>
      </div>
      <p className="max-w-3xl text-sm text-muted">
        Todos los comprobantes con sus efectos: cuenta corriente, stock ingresado y descuento. Cada fila abre la pantalla
        para editar datos, renglones y costos.
      </p>
      <ListaComprobantes />
    </div>
  );
}
