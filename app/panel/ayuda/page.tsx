import { readFileSync } from "node:fs";
import path from "node:path";

export const metadata = { title: "Ayuda del panel" };

// La ayuda vive en content/ayuda.html (un solo archivo, con su propio buscador y vistas por rol).
// Se muestra en un marco para que sus estilos no se mezclen con los del panel.
// Para actualizarla se reemplaza ese archivo.
const html = readFileSync(path.join(process.cwd(), "content", "ayuda.html"), "utf8");

export default function Ayuda() {
  return (
    <iframe
      title="Ayuda del panel"
      srcDoc={html}
      className="h-[calc(100vh-3rem)] w-full rounded-lg border border-line bg-white"
    />
  );
}
