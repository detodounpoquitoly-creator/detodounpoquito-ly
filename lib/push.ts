import webpush from "web-push";
import { supabaseAdmin } from "@/lib/supabase/admin";

let configurado = false;
function configurar() {
  if (configurado) return;
  webpush.setVapidDetails(process.env.VAPID_SUBJECT!, process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!, process.env.VAPID_PRIVATE_KEY!);
  configurado = true;
}

export type Aviso = { titulo: string; cuerpo: string; url: string };

// Envía el aviso a todas las suscripciones. Borra las que el navegador ya dio de baja.
export async function avisarATodos(aviso: Aviso) {
  configurar();
  const sb = supabaseAdmin();
  const { data: subs, error } = await sb.from("push_suscripciones").select("endpoint,p256dh,auth");
  if (error) throw new Error(error.message);
  const payload = JSON.stringify(aviso);
  let enviados = 0;
  await Promise.all((subs ?? []).map(async (s) => {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 86400 });
      enviados++;
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) await sb.from("push_suscripciones").delete().eq("endpoint", s.endpoint);
    }
  }));
  return { enviados, total: subs?.length ?? 0 };
}
