import Link from "next/link";
import { redirect } from "next/navigation";
import { usuarioActual } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import ListaComprobantes, { type Fila } from "./lista-comprobantes";

export const metadata = { title: "Comprobantes | De Todo Un Poquito" };
export const dynamic = "force-dynamic";

export default async function Page() {
  const { rol } = await usuarioActual();
  if (rol !== "administrador") redirect("/panel");

  // Se lee con el cliente de servicio: la vista tiene subconsultas y con RLS por fila supera el timeout.
  const { data, error } = await supabaseAdmin()
    .from("v_comprobantes_lista")
    .select("*")
    .order("fecha_comprobante", { ascending: false })
    .order("id_comprobante", { ascending: false })
    .limit(1000);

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
      {error && <p className="text-sm text-red-600">{error.message}</p>}
      <ListaComprobantes filas={(data ?? []) as unknown as Fila[]} />
    </div>
  );
}
