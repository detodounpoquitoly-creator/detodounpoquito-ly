import { readFileSync } from "node:fs";
import path from "node:path";
import { redirect } from "next/navigation";
import { usuarioActual } from "@/lib/supabase/server";
import { podarAyuda } from "@/lib/ayuda-vista";

export const metadata = { title: "Ayuda del panel" };

// La ayuda vive en content/ayuda.html (un solo archivo, con su propio buscador y vistas por rol).
// Se muestra en un marco para que sus estilos no se mezclen con los del panel.
// Para actualizarla se reemplaza ese archivo.
// Se pone según quién entra (lib/ayuda-vista.ts): el administrador ve toda la ayuda, el vendedor
// solo la de su rol con los permisos que tiene, y el cliente no ve ayuda del panel.
// La lectura va dentro del componente (no al importar el módulo): en el Worker de Cloudflare el
// archivo no viaja en el paquete, y así la página avisa en vez de romper con un error 500.
function leerAyuda(): string | null {
  try { return readFileSync(path.join(process.cwd(), "content", "ayuda.html"), "utf8"); } catch { return null; }
}

export default async function Ayuda() {
  const { user, rol, permisos } = await usuarioActual();
  if (!user) redirect("/login");
  if (rol === "cliente") redirect("/"); // el cliente no ve la ayuda del panel
  const html = leerAyuda();
  if (html == null) {
    return (
      <div className="rounded-lg border border-line bg-white p-6 text-sm">
        <p className="font-semibold">La ayuda no está disponible en esta dirección.</p>
        <p className="mt-2 text-muted">
          Abrila desde <a className="underline" href="https://detodounpoquito.vercel.app/panel/ayuda">detodounpoquito.vercel.app/panel/ayuda</a>.
        </p>
      </div>
    );
  }
  const vista = podarAyuda(html, { rol, permisos });
  return (
    <iframe
      title="Ayuda del panel"
      srcDoc={vista}
      className="h-[calc(100vh-3rem)] w-full rounded-lg border border-line bg-white"
    />
  );
}
