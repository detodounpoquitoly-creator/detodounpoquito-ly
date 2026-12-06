import Link from "next/link";
import { redirect } from "next/navigation";
import { usuarioActual } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import ListaComprobantes, { type Fila, type Proveedor } from "./lista-comprobantes";

export const metadata = { title: "Comprobantes | De Todo Un Poquito" };
export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<{ prov?: string }> }) {
  const sp = await searchParams;
  const { rol } = await usuarioActual();
  if (rol !== "administrador") redirect("/panel");

  // Se lee con el cliente de servicio: la vista tiene subconsultas y con RLS por fila supera el timeout.
  const [{ data, error }, provs, cuentas, efectosCosto] = await Promise.all([
    supabaseAdmin().from("v_comprobantes_lista").select("*").order("fecha_comprobante", { ascending: false }).order("id_comprobante", { ascending: false }).limit(1000),
    supabaseAdmin().from("proveedores").select("id_proveedor,razon_social").order("razon_social"),
    supabaseAdmin().from("cuentas_proveedor").select("id_proveedor,saldo_deuda"),
    // Efecto de costo: cuándo se aplicaron los costos del comprobante (confirmacion_costos).
    supabaseAdmin().from("comprobantes_compra").select("id_comprobante,confirmacion_costos").not("confirmacion_costos", "is", null),
  ]);
  const costos = Object.fromEntries(((efectosCosto.data ?? []) as unknown as { id_comprobante: number; confirmacion_costos: string }[]).map((c) => [c.id_comprobante, c.confirmacion_costos]));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-bold">Comprobantes</h1>
        <Link href="/panel/ingreso/revision" className="text-sm underline">← Revisión</Link>
      </div>
      <p className="max-w-3xl text-sm text-muted">
        Todos los comprobantes con sus efectos: cuenta corriente, stock ingresado y descuento. Cada fila abre la pantalla
        para editar datos, renglones y costos. Filtrá por proveedor para ver el saldo de su cuenta.
      </p>
      {error && <p className="text-sm text-neutral-600">{error.message}</p>}
      <ListaComprobantes
        filas={(data ?? []) as unknown as Fila[]}
        proveedores={(provs.data ?? []) as unknown as Proveedor[]}
        saldos={Object.fromEntries(((cuentas.data ?? []) as unknown as { id_proveedor: number; saldo_deuda: number }[]).map((c) => [c.id_proveedor, Number(c.saldo_deuda)]))}
        costos={costos}
        provInicial={Number(sp.prov) || null}
      />
    </div>
  );
}
