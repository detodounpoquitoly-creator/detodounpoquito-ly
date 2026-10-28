import { supabaseAdmin } from "@/lib/supabase/admin";
import { usuarioActual } from "@/lib/supabase/server";

// Guarda la suscripción del navegador del cliente. Cualquiera puede suscribirse; no hace falta cuenta.
// Con sesión iniciada queda asociada al cliente, para mandarle solo a él el aviso de reposición.
export async function POST(req: Request) {
  const s = (await req.json().catch(() => null)) as { endpoint?: string; keys?: { p256dh?: string; auth?: string } } | null;
  if (!s?.endpoint || !s.endpoint.startsWith("https://") || !s.keys?.p256dh || !s.keys?.auth) {
    return Response.json({ error: "Suscripción inválida" }, { status: 400 });
  }
  const { user } = await usuarioActual();
  const fila = { endpoint: s.endpoint, p256dh: s.keys.p256dh, auth: s.keys.auth, ...(user ? { user_id: user.id } : {}) };
  // Sin sesión no se pisa el cliente que ya tenía asociado.
  const { error } = await supabaseAdmin()
    .from("push_suscripciones")
    .upsert(fila, { onConflict: "endpoint", ignoreDuplicates: !user });
  if (error) return Response.json({ error: error.message }, { status: 500 });
  return Response.json({ ok: true });
}
