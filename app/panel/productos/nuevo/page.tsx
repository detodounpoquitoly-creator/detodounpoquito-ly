import { redirect } from "next/navigation";
import { usuarioActual } from "@/lib/supabase/server";
import ProductoForm from "@/components/panel/ProductoForm";

export const dynamic = "force-dynamic";

export default async function NuevoProductoPage({
  searchParams,
}: {
  searchParams: Promise<{ item?: string; nombre?: string; marca?: string; costo?: string }>;
}) {
  const { user, rol, permisos } = await usuarioActual();
  if (!user) redirect("/login");
  if (rol !== "administrador" && !(rol === "vendedor" && permisos.includes("productos.datos"))) redirect("/panel/productos");

  const { item, nombre, marca, costo } = await searchParams;
  const idItem = item ? Number(item) : undefined;
  const costoInicial = costo ? Number(costo) : undefined;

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
      <ProductoForm
        vista="stock"
        idItem={idItem}
        nombreInicial={nombre ?? ""}
        marcaInicial={marca ?? ""}
        costoInicial={costoInicial}
        verMargenes={rol === "administrador"}
      />
    </div>
  );
}
