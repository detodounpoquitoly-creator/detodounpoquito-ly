import { usuarioActual } from "@/lib/supabase/server";
import { guardarApariencia } from "./acciones";

const campo = "mt-1 w-full rounded-lg border border-line bg-transparent px-3 py-2";

export default async function Apariencia({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { ok, error } = await searchParams;
  const { sb } = await usuarioActual();
  const { data } = await sb.from("configuracion").select("clave,valor");
  const v = Object.fromEntries((data ?? []).map((r) => [r.clave, r.valor ?? ""]));

  return (
    <div className="max-w-2xl">
      <h1 className="text-2xl font-bold">Apariencia</h1>
      <p className="mt-1 text-sm text-muted">Foto de portada de la tienda y links de redes.</p>
      {ok && <p className="mt-4 rounded-lg bg-green-100 px-4 py-2 text-sm text-green-900">{ok}</p>}
      {error && <p className="mt-4 rounded-lg bg-red-100 px-4 py-2 text-sm text-red-900">{error}</p>}

      <form action={guardarApariencia} className="mt-6 space-y-5">
        <label className="block text-sm font-semibold">Imagen de portada
          <span className="block text-xs font-normal text-muted">JPG, PNG o WebP · horizontal · máx. 500 KB</span>
          <input type="file" name="imagen" accept="image/jpeg,image/png,image/webp" className="mt-2 block w-full text-sm" />
        </label>
        <fieldset className="space-y-2 text-sm font-semibold">
          <legend className="mb-1">Cómo se muestra la imagen</legend>
          <label className="flex items-center gap-2 font-normal"><input type="radio" name="modo" value="banner" defaultChecked={v.imagen_portada_modo !== "fondo"} /> Banner arriba de la tienda</label>
          <label className="flex items-center gap-2 font-normal"><input type="radio" name="modo" value="fondo" defaultChecked={v.imagen_portada_modo === "fondo"} /> Fondo fijo y translúcido (se queda detrás mientras se navega)</label>
        </fieldset>
        {v.imagen_portada && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={v.imagen_portada} alt="Portada actual" className="max-h-56 rounded-lg border border-line" />
        )}
        <label className="block text-sm font-semibold">Instagram
          <input name="instagram" defaultValue={v.instagram} placeholder="https://www.instagram.com/..." className={campo} />
        </label>
        <label className="block text-sm font-semibold">Facebook
          <input name="facebook" defaultValue={v.facebook} placeholder="https://www.facebook.com/..." className={campo} />
        </label>
        <button className="rounded-lg bg-accent px-4 py-2 font-semibold text-accent-fg">Guardar</button>
      </form>
    </div>
  );
}
