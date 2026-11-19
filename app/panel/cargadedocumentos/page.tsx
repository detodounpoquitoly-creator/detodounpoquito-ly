import { redirect } from "next/navigation";
import Link from "next/link";
import { usuarioActual } from "@/lib/supabase/server";
import CargaDocumentos from "./carga-documentos";
import BorrarBorrador from "./borrar-borrador";

export const metadata = { title: "Cargar documentos | De Todo Un Poquito" };

export default async function Page() {
  const { rol, sb } = await usuarioActual();
  if (rol !== "administrador") redirect("/panel");

  const [{ data: provs }, { data: borradores }] = await Promise.all([
    sb.from("proveedores").select("id_proveedor,razon_social").order("razon_social"),
    sb.from("comprobantes_compra").select("id_comprobante,fecha_comprobante,id_proveedor,numero_comprobante").eq("estado", "BORRADOR").order("id_comprobante", { ascending: false }).limit(20),
  ]);

  const nombreProv = new Map((provs ?? []).map((p) => [p.id_proveedor, p.razon_social]));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold">Cargar documentos</h1>
        <p className="mt-1 text-sm text-muted">
          Sacá una foto o subí el archivo. Se guarda como borrador y lo terminás de completar en la pantalla del comprobante.
        </p>
      </div>

      <CargaDocumentos proveedores={(provs ?? []) as { id_proveedor: number; razon_social: string }[]} />

      <div>
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">Borradores sin terminar</h2>
        {(borradores ?? []).length === 0 ? (
          <p className="mt-2 text-sm text-muted">No hay borradores.</p>
        ) : (
          <ul className="mt-2 divide-y divide-line rounded-xl border border-line">
            {(borradores ?? []).map((b) => (
              <li key={b.id_comprobante} className="flex items-center justify-between gap-3 p-3 text-sm">
                <span>{nombreProv.get(b.id_proveedor) ?? "—"} · {b.fecha_comprobante} · {b.numero_comprobante}</span>
                <Link className="underline" href={`/panel/ingreso/revision/${b.id_comprobante}`}>Completar</Link>
                <BorrarBorrador id={b.id_comprobante} numero={b.numero_comprobante} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
