import { redirect } from "next/navigation";
import { usuarioActual } from "@/lib/supabase/server";
import ProductoAlta from "@/components/panel/ProductoAlta";

export const dynamic = "force-dynamic";

export default async function NuevoProductoPage({
  searchParams,
}: {
  searchParams: Promise<{ item?: string; nombre?: string; marca?: string }>;
}) {
  const { user, rol } = await usuarioActual();
  if (!user) redirect("/login");
  if (rol !== "administrador") redirect("/panel");

  const { item, nombre, marca } = await searchParams;
  const idItem = item ? Number(item) : undefined;

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-xl font-bold">Nuevo producto</h1>
        {idItem && (
          <p className="text-sm text-muted mt-0.5">
            Al guardar se vinculará automáticamente al ítem del comprobante
          </p>
        )}
      </div>
      <ProductoAlta
        idItem={idItem}
        nombreInicial={nombre ?? ""}
        marcaInicial={marca ?? ""}
      />
    </div>
  );
}
