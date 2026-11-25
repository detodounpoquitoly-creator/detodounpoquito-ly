import { supabaseCatalogo } from "@/lib/supabase/publico";
import Link from "next/link";
import { redirect } from "next/navigation";
import { usuarioActual } from "@/lib/supabase/server";
import { traerTodo } from "@/lib/supabase/todo";
import ThemeToggle from "@/components/theme-toggle";
import MisMascotas, { type ProdWeb } from "./mis-mascotas";

export const metadata = { title: "Mis mascotas | De Todo Un Poquito" };

export default async function Mascotas() {
  const { sb, user } = await usuarioActual();
  if (!user) redirect("/login");
  const { data } = await traerTodo((a, b) => supabaseCatalogo().from("catalogo_web").select("id_producto,nombre,categoria")
    .order("nombre").order("id_producto").range(a, b));
  return (
    <div className="mx-auto max-w-3xl px-4 pb-16">
      <header className="flex items-center justify-between py-5">
        <Link href="/" className="text-lg font-bold">De Todo Un <span className="text-accent">Poquito</span></Link><ThemeToggle />
      </header>
      <h1 className="text-xl font-bold">Mis mascotas</h1>
      <p className="mt-1 mb-4 text-sm text-muted">Cargá su alimento y su calendario (pipeta, baño, vacunas…): te avisamos unos días antes de que toque.</p>
      <MisMascotas productos={(data ?? []) as ProdWeb[]} />
    </div>
  );
}
