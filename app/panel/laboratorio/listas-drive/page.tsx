import Link from "next/link";
import { redirect } from "next/navigation";
import { usuarioActual } from "@/lib/supabase/server";
import { ENCABEZADOS_LISTAS } from "@/lib/listas-proveedores";
import { ListasDrive } from "@/components/panel/ListasDrive";

export const metadata = { title: "Listas de proveedores | De Todo Un Poquito" };

const ETIQUETA_IVA: Record<string, string> = {
  sin_iva: "sin IVA",
  con_iva: "con IVA (÷1,21)",
  desconocido: "a confirmar",
};

// Mantenimiento de las carpetas Proveedores/<proveedor>/Listas en Drive.
// Deja el encabezado de cada lista (cual columna es X) y archiva las listas viejas en Descartes/.
export default async function Page() {
  const { rol } = await usuarioActual();
  if (rol !== "administrador") redirect("/panel");

  const conDescartes = ENCABEZADOS_LISTAS.filter((e) => e.descartes.length > 0).length;
  const aConfirmar = ENCABEZADOS_LISTAS.filter((e) => e.ivaEnX === "desconocido").length;

  return (
    <div className="space-y-6">
      <div>
        <Link href="/panel/laboratorio" className="text-sm underline">
          ← Laboratorio
        </Link>
        <h1 className="mt-2 text-xl font-bold">Listas de precios por proveedor</h1>
        <p className="mt-1 max-w-3xl text-sm text-muted">
          {ENCABEZADOS_LISTAS.length} proveedores con carpeta Listas. X es el costo base (sin descuento, sin IVA, sin
          percepciones). {aConfirmar} listas traen una sola columna de precio sin decir si tiene IVA: quedan marcadas
          “a confirmar”. {conDescartes} proveedores tienen listas viejas para archivar.
        </p>
      </div>

      <ListasDrive />

      <div className="overflow-x-auto rounded-xl border border-line">
        <table className="w-full text-sm">
          <thead className="bg-hover text-left">
            <tr>
              <th className="p-2">Proveedor</th>
              <th className="p-2">Vigencia</th>
              <th className="p-2">Formato</th>
              <th className="p-2">X (costo base)</th>
              <th className="p-2">IVA en X</th>
              <th className="p-2">Descartes</th>
            </tr>
          </thead>
          <tbody>
            {ENCABEZADOS_LISTAS.map((e) => (
              <tr key={e.proveedor} className="border-t border-line align-top">
                <td className="p-2 font-medium">{e.proveedor}</td>
                <td className="p-2">{e.vigencia}</td>
                <td className="p-2 text-muted">{e.formato.replace(/_/g, " ")}</td>
                <td className="p-2">{e.columnaX}</td>
                <td className="p-2">{ETIQUETA_IVA[e.ivaEnX] ?? e.ivaEnX}</td>
                <td className="p-2">{e.descartes.length || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="text-xs text-muted">
        Para que el servidor pueda escribir en Drive, el OAuth del administrador tiene que estar autorizado con el scope
        completo. Si la última autorización fue de solo lectura, abrí{" "}
        <Link href="/api/admin/drive/oauth/start" className="underline">
          /api/admin/drive/oauth/start
        </Link>
        , aprobá el acceso y guardá el nuevo GOOGLE_OAUTH_REFRESH_TOKEN en Vercel.
      </p>
    </div>
  );
}
