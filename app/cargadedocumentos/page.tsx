import Link from "next/link";
import { redirect } from "next/navigation";
import { usuarioActual } from "@/lib/supabase/server";
import { PANEL_URL, origenDe, rutaCarga } from "@/lib/origen-carga";
import CargaDocumentos, { type ReglaEfecto } from "@/app/panel/cargadedocumentos/carga-documentos";
import BorrarBorrador from "@/app/panel/cargadedocumentos/borrar-borrador";

export const metadata = { title: "Cargar comprobantes | De Todo Un Poquito" };

// Pantalla única para cargar comprobantes y listas (desde el tablero y desde el panel).
// Orden: tipo de documento, foto o archivo, proveedor y efectos (precargados con la regla del proveedor).
export default async function Page({ searchParams }: { searchParams: Promise<{ origen?: string; tipo?: string; proveedor?: string; desde?: string }> }) {
  const sp = await searchParams;
  // Botón volver según de dónde se entró (Panel o Tablero).
  const desde = origenDe(sp.desde);
  const { user, rol, sb } = await usuarioActual();
  // Sin sesión: entra y vuelve directo a este formulario.
  if (!user) redirect(`/login?next=${encodeURIComponent(rutaCarga(desde))}`);
  if (rol !== "administrador") redirect("/tablero");

  const origenInicial = sp.origen === "camara" || sp.origen === "archivo" || sp.origen === "drive" ? sp.origen : undefined;
  const tipoInicial = sp.tipo === "lista" ? "lista" : sp.tipo === "comprobante" ? "comprobante" : undefined;
  const proveedorInicial = sp.proveedor && /^\d+$/.test(sp.proveedor) ? sp.proveedor : "";

  const [{ data: provs }, { data: borradores }, { data: reglas }] = await Promise.all([
    sb.from("proveedores").select("id_proveedor,razon_social").order("razon_social"),
    sb.from("comprobantes_compra").select("id_comprobante,fecha_comprobante,id_proveedor,numero_comprobante").eq("estado", "BORRADOR").order("id_comprobante", { ascending: false }).limit(20),
    // Regla de efectos por proveedor + tipo: precarga el bloque «4 · Efectos».
    sb.from("regla_impacto_proveedor").select("id_proveedor,tipo_comprobante,accion_cta_cte,accion_stock,accion_costo"),
  ]);

  const nombreProv = new Map((provs ?? []).map((p) => [p.id_proveedor, p.razon_social]));

  return (
    <div className="mx-auto w-full max-w-4xl space-y-8 bg-white px-4 py-6 text-neutral-900 sm:px-8 dark:bg-neutral-950 dark:text-neutral-100">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-neutral-500">De Todo Un Poquito</p>
          <h1 className="mt-1 text-2xl font-bold sm:text-3xl">Cargar comprobantes</h1>
          <p className="mt-1 max-w-2xl text-sm text-neutral-600 dark:text-neutral-300">
            Sacá una foto o elegí el archivo. Se guarda como borrador y lo terminás de completar en la pantalla del comprobante.
          </p>
        </div>
        {desde === "panel" ? (
          <a href={PANEL_URL} className="rounded-xl border border-neutral-300 px-4 py-2.5 text-sm font-semibold hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800 touch-manipulation">
            ← Panel
          </a>
        ) : (
          <Link href="/tablero" className="rounded-xl border border-neutral-300 px-4 py-2.5 text-sm font-semibold hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800 touch-manipulation">
            ← Tablero
          </Link>
        )}
      </header>

      <CargaDocumentos
        proveedores={(provs ?? []) as { id_proveedor: number; razon_social: string }[]}
        origenInicial={origenInicial}
        tipoInicial={tipoInicial}
        proveedorInicial={proveedorInicial}
        reglas={(reglas ?? []) as ReglaEfecto[]}
      />

      <section className="space-y-3">
        <h2 className="text-[11px] font-semibold uppercase tracking-[0.22em] text-neutral-500">Borradores sin terminar</h2>
        {(borradores ?? []).length === 0 ? (
          <p className="rounded-2xl border border-neutral-300 p-4 text-sm text-neutral-600 dark:border-neutral-700 dark:text-neutral-300">No hay borradores.</p>
        ) : (
          <ul className="divide-y divide-neutral-200 rounded-2xl border border-neutral-300 dark:divide-neutral-800 dark:border-neutral-700">
            {(borradores ?? []).map((b) => (
              <li key={b.id_comprobante} className="flex flex-wrap items-center gap-3 p-3 text-sm">
                <span className="min-w-0 flex-1 truncate">
                  {nombreProv.get(b.id_proveedor) ?? "—"} · {b.fecha_comprobante} · {b.numero_comprobante}
                </span>
                <Link className="rounded-xl border border-neutral-300 px-4 py-2 font-semibold hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800 touch-manipulation" href={`/panel/ingreso/comprobantes/${b.id_comprobante}`}>Completar</Link>
                <BorrarBorrador id={b.id_comprobante} numero={b.numero_comprobante} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
