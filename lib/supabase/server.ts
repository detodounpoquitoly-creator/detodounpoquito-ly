import { createServerClient } from "@supabase/ssr";
import { SUPABASE_KEY } from "@/lib/supabase/key";
import { cookies } from "next/headers";
export async function supabaseServer() {
  const store = await cookies();
  return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, SUPABASE_KEY, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => { try { list.forEach(({ name, value, options }) => store.set(name, value, options)); } catch {} },
    },
  });
}
export type Rol = "cliente" | "vendedor" | "administrador";
export async function usuarioActual() {
  const sb = await supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return { sb, user: null, rol: null as Rol | null, nombre: null as string | null, permisos: [] as string[] };
  const { data } = await sb.from("perfiles").select("rol,nombre,permisos").eq("id", user.id).single();
  return { sb, user, rol: (data?.rol ?? "cliente") as Rol, nombre: (data?.nombre ?? user.email) as string, permisos: (data?.permisos ?? []) as string[] };
}
