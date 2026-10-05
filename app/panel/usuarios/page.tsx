import { supabaseServer } from "@/lib/supabase/server";
import Usuarios, { type Perfil } from "./usuarios-lista";

export default async function UsuariosPage() {
  const sb = await supabaseServer();
  const { data, error } = await sb.from("perfiles").select("id,nombre,email,rol,permisos")
    .in("rol", ["vendedor", "administrador"]).order("rol").order("nombre");
  return (
    <div>
      <h1 className="mb-1 text-xl font-bold">Usuarios y permisos</h1>
      <p className="mb-4 text-sm text-muted">Tildá lo que cada vendedor puede usar; al destildar, pierde el acceso al instante.</p>
      {error && <p className="mb-3 text-accent">{error.message}</p>}
      <Usuarios perfiles={(data ?? []) as Perfil[]} />
    </div>
  );
}
