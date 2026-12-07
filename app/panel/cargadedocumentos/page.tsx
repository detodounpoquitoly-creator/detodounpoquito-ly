import { redirect } from "next/navigation";
import Link from "next/link";
import { usuarioActual } from "@/lib/supabase/server";
import CargaDocumentos from "./carga-documentos";
import BorrarBorrador from "./borrar-borrador";

export const metadata = { title: "Cargar documentos | De Todo Un Poquito" };

// Estilo tablero: blanco, gris y negro, sin acento de color.
export default async function Page({ searchParams }: { searchParams: Promise<{ origen?: string; tipo?: string; proveedor?: string }> }) {
  const { rol, sb } = await usuarioActual();
  if (rol !== "administrador") redirect("/panel");

  // Lo que se eligió en el cartel del tablero (cámara / archivo, tipo y proveedor).
  const sp = await searchParams;
  const origenInicial = sp.origen === "camara" || sp.origen === "archivo" || sp.origen === "drive" ? sp.origen : undefined;
  const tipoInicial = sp.tipo === "lista" ? "lista" : sp.tipo === "comprobante" ? "comprobante" : undefined;
  const proveedorInicial = sp.proveedor && /^\d+$/.test(sp.proveedor) ? sp.proveedor : "";

  const [{ data: provs }, { data: borradores }] = await Promise.all([
    sb.from("proveedores").select("id_proveedor,razon_social").order("razon_social"),
    sb.from("comprobantes_compra").select("id_comprobante,fecha_comprobante,id_proveedor,numero_comprobante").eq("estado", "BORRADOR").order("id_comprobante", { ascending: false }).limit(20),
  ]);

  const nombreProv = new Map((provs ?? []).map((p) => [p.id_proveedor, p.razon_social]));

  return (
    <div className="mx-auto max-w-5xl space-y-8">
      <header>
        <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-muted">De Todo Un Poquito</p>
        <h1 className="mt-1 text-2xl font-bold sm:text-3xl">Cargar documentos</h1>
        <p className="mt-1 max-w-2xl text-sm text-muted">
          Sacá una foto o subí el archivo. Se guarda como borrador y lo terminás de completar en la pantalla del comprobante.
        </p>
      </header>

      <CargaDocumentos
        proveedores={(provs ?? []) as { id_proveedor: number; razon_social: string }[]}
        origenInicial={origenInicial}
        tipoInicial={tipoInicial}
        proveedorInicial={proveedorInicial}
      />

      <section>
        <h2 className="text-[11px] font-semibold uppercase tracking-[0.22em] text-muted">Borradores sin terminar</h2>
        {(borradores ?? []).length === 0 ? (
          <p className="mt-3 rounded-2xl border border-line bg-panel p-4 text-sm text-muted">No hay borradores.</p>
        ) : (
          <ul className="mt-3 divide-y divide-line rounded-2xl border border-line bg-panel">
            {(borradores ?? []).map((b) => (
              <li key={b.id_comprobante} className="flex flex-wrap items-center gap-3 p-3 text-sm">
                <span className="min-w-0 flex-1 truncate">
                  {nombreProv.get(b.id_proveedor) ?? "—"} · {b.fecha_comprobante} · {b.numero_comprobante}
                </span>
                <Link className="rounded-lg border border-line px-3 py-1.5 font-medium hover:bg-hover" href={`/panel/ingreso/revision/${b.id_comprobante}`}>Completar</Link>
                <BorrarBorrador id={b.id_comprobante} numero={b.numero_comprobante} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
