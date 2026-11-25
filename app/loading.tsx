import { supabaseAdmin } from "@/lib/supabase/admin";
import { configCarga } from "@/lib/apariencia-carga";
import CargaTienda from "@/components/carga-tienda";

// Cargador de la tienda: muestra la imagen que eligió el administrador en Apariencia.
// Por defecto, el logo del local (ya incluye el nombre) con una animación suave.
export default async function Cargando() {
  const { data } = await supabaseAdmin().from("configuracion")
    .select("clave,valor")
    .in("clave", ["cargando_imagen", "cargando_texto", "cargando_animacion"]);
  const cfg = configCarga(Object.fromEntries((data ?? []).map((r) => [r.clave, r.valor ?? ""])));

  return (
    <div aria-busy="true" aria-label="Cargando la tienda" className="space-y-6">
      <div className="flex flex-col items-center gap-2 py-6 text-muted">
        <CargaTienda imagen={cfg.imagen} animacion={cfg.animacion} className="h-20 sm:h-24" />
        {cfg.texto && <p className="text-sm">{cfg.texto}</p>}
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
        {Array.from({ length: 8 }).map((_, i) => <div key={i} className="h-64 animate-pulse rounded-xl border border-line bg-panel" />)}
      </div>
    </div>
  );
}
