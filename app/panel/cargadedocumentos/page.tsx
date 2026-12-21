import { redirect } from "next/navigation";

// La carga de comprobantes vive en /cargadedocumentos (tablero y panel usan esa pantalla).
// Esta ruta queda como redirección para los enlaces guardados y conserva los parámetros.
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(sp)) if (typeof v === "string") q.set(k, v);
  const s = q.toString();
  redirect(s ? `/cargadedocumentos?${s}` : "/cargadedocumentos");
}
