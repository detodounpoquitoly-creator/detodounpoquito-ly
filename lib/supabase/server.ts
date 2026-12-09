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
  // Si el token venció y el refresh falla (sesión en dos pestañas, por ejemplo), getUser puede
  // rechazar. Nunca se deja escapar: las rutas responden JSON (401) y no una página de error HTML.
  type Usuario = Awaited<ReturnType<typeof sb.auth.getUser>>["data"]["user"];
  let user: Usuario | null = null;
  try { user = (await sb.auth.getUser()).data.user; } catch { user = null; }
  if (!user) return { sb, user: null, rol: null as Rol | null, nombre: null as string | null, permisos: [] as string[] };
  type Perfil = { rol?: string | null; nombre?: string | null; permisos?: string[] | null };
  let data: Perfil | null = null;
  try {
    const r = await sb.from("perfiles").select("rol,nombre,permisos").eq("id", user.id).single();
    data = (r.data ?? null) as Perfil | null;
  } catch { data = null; }
  return { sb, user, rol: (data?.rol ?? "cliente") as Rol, nombre: (data?.nombre ?? user.email) as string, permisos: (data?.permisos ?? []) as string[] };
}
