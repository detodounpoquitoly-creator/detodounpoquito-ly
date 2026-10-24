import { redirect } from "next/navigation";

// El alta pasó a /panel/productos/nuevo: redirige conservando los datos del ítem del comprobante (mapeo).
export default async function NuevoStock({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const q = new URLSearchParams(await searchParams).toString();
  redirect("/panel/productos/nuevo" + (q ? "?" + q : ""));
}
