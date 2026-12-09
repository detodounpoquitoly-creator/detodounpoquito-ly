import { createServerClient } from "@supabase/ssr";
import { SUPABASE_KEY } from "./lib/supabase/key";
import { NextResponse, type NextRequest } from "next/server";
export async function proxy(req: NextRequest) {
  let res = NextResponse.next({ request: req });
  try {
    const sb = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, SUPABASE_KEY, {
      cookies: {
        getAll: () => req.cookies.getAll(),
        setAll: (list) => {
          list.forEach(({ name, value }) => req.cookies.set(name, value));
          res = NextResponse.next({ request: req });
          list.forEach(({ name, value, options }) => res.cookies.set(name, value, options));
        },
      },
    });
    await sb.auth.getUser();
  } catch (err) {
    // Si el refresh del token falla (por ejemplo, dos pestañas rotando el mismo refresh token a la vez),
    // el pedido sigue de largo en vez de cortarse con una página de error HTML: la pantalla recibe
    // el JSON real de la ruta (401 si la sesión venció) y puede pedir volver a entrar.
    console.error("Proxy: no se pudo validar la sesión —", err instanceof Error ? err.message : String(err));
  }
  return res;
}
export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
