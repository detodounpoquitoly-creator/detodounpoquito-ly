import { NextRequest, NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { origenDe, rutaCarga } from "@/lib/origen-carga";

// Entrada directa desde el Panel a Cargar comprobantes (pedido de Ly, 21/12/2026).
// El Panel manda un código de un solo uso que vence a los 60 segundos (tabla traspaso_sesion).
// Acá se canjea del lado del servidor y se abre la sesión de ese mismo usuario en el tablero:
// sin contraseñas ni tokens en el enlace. Si el código no sirve, se usa la sesión que ya tenga el
// tablero y, si no hay ninguna, se pide entrar y después va directo al formulario.
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const destino = rutaCarga(origenDe(url.searchParams.get("desde")));
  const codigo = url.searchParams.get("c") ?? "";
  const ir = (ruta: string) => {
    const r = NextResponse.redirect(new URL(ruta, url.origin), 303);
    r.headers.set("Cache-Control", "no-store");
    r.headers.set("Referrer-Policy", "no-referrer");
    return r;
  };

  const sb = await supabaseServer();
  if (/^[0-9a-f]{48}$/.test(codigo)) {
    try {
      const admin = supabaseAdmin();
      const { data: uid } = await admin.rpc("consumir_traspaso_sesion", { p_codigo: codigo });
      if (typeof uid === "string" && uid) {
        const { data: u } = await admin.auth.admin.getUserById(uid);
        const email = u?.user?.email;
        if (email) {
          // Enlace de acceso generado en el servidor (no se manda ningún mail) y canjeado al instante.
          const { data: link } = await admin.auth.admin.generateLink({ type: "magiclink", email });
          const hash = link?.properties?.hashed_token;
          if (hash) {
            const { error } = await sb.auth.verifyOtp({ type: "magiclink", token_hash: hash });
            if (!error) return ir(destino);
            console.error("Entrar: no se pudo abrir la sesión —", error.message);
          }
        }
      }
    } catch (e) {
      console.error("Entrar: fallo al canjear el código —", e instanceof Error ? e.message : String(e));
    }
  }

  // Sin código válido: si el tablero ya tiene sesión va directo; si no, entra y vuelve al formulario.
  const { data: { user } } = await sb.auth.getUser();
  if (user) return ir(destino);
  return ir(`/login?next=${encodeURIComponent(destino)}`);
}
