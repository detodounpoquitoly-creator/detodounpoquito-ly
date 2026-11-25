import Link from "next/link";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { configCarga } from "@/lib/apariencia-carga";
import CargaTienda from "@/components/carga-tienda";

export const metadata = { title: "Página no encontrada · De Todo Un Poquito" };

export default async function NoEncontrada() {
  const { data } = await supabaseAdmin().from("configuracion")
    .select("clave,valor")
    .in("clave", ["cargando_imagen", "cargando_texto", "cargando_animacion"]);
  const cfg = configCarga(Object.fromEntries((data ?? []).map((r) => [r.clave, r.valor ?? ""])));

  return (
    <main className="grid min-h-screen place-items-center px-4">
      <div className="w-full max-w-sm space-y-4 rounded-2xl border border-line bg-panel p-6 text-center">
        <div className="flex justify-center"><CargaTienda imagen={cfg.imagen} animacion={cfg.animacion} className="h-20" /></div>
        <h1 className="text-xl font-bold">No encontramos esa página</h1>
        <p className="text-sm text-muted">Olfateamos por todos lados y no está. Puede que el link esté viejo o mal escrito.</p>
        <Link href="/" className="block w-full rounded-lg bg-accent py-2.5 text-sm font-semibold text-accent-fg">Volver al inicio</Link>
      </div>
    </main>
  );
}
