import Link from "next/link";
import { redirect } from "next/navigation";
import { usuarioActual } from "@/lib/supabase/server";
import ImportarHistorial from "./importar-historial";

export const metadata = { title: "Importar historial | De Todo Un Poquito" };

export default async function Page() {
  const { rol } = await usuarioActual();
  if (rol !== "administrador") redirect("/panel");
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-bold">Importar historial de ingresos</h1>
        <Link href="/panel/ingreso/ingresos" className="text-sm underline">← Ingresos</Link>
      </div>
      <p className="max-w-3xl text-sm text-muted">
        Subí la planilla (CSV). Se guarda el <b>total acumulado</b> por producto y la fecha de corte: el sistema suma después
        lo que registre por su cuenta. El stock de la planilla queda como referencia, no reemplaza el stock real.
      </p>
      <ImportarHistorial />
    </div>
  );
}
