import { supabaseAdmin } from "@/lib/supabase/admin";

// Guarda la suscripción del navegador del cliente. Cualquiera puede suscribirse; no hace falta cuenta.
export async function POST(req: Request) {
  const s = (await req.json().catch(() => null)) as { endpoint?: string; keys?: { p256dh?: string; auth?: string } } | null;
  if (!s?.endpoint || !s.endpoint.startsWith("https://") || !s.keys?.p256dh || !s.keys?.auth) {
    return Response.json({ error: "Suscripción inválida" }, { status: 400 });
  }
  const { error } = await supabaseAdmin()
    .from("push_suscripciones")
    .upsert({ endpoint: s.endpoint, p256dh: s.keys.p256dh, auth: s.keys.auth }, { onConflict: "endpoint", ignoreDuplicates: true });
  if (error) return Response.json({ error: error.message }, { status: 500 });
  return Response.json({ ok: true });
}
