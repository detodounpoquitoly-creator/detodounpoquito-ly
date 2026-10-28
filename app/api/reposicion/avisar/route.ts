import { NextResponse, type NextRequest } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { avisarAUsuario } from "@/lib/push";

// Aviso diario (cron de Vercel, ver vercel.json). Vercel manda "Authorization: Bearer CRON_SECRET".
// - Reposición: mascotas cuyo alimento se termina en `reposicion_dias_aviso` días o menos.
// - Calendario: cuidados con recordatorio (pipeta, baño, vacuna...) que vencen en ese plazo.
// Las funciones de la base los marcan como avisados, así cada vencimiento se avisa una sola vez.
const cuando = (d: number) => (d > 1 ? `en ${d} días` : d === 1 ? "mañana" : d === 0 ? "hoy" : "ya");

export async function GET(req: NextRequest) {
  const secreto = process.env.CRON_SECRET;
  if (!secreto || req.headers.get("authorization") !== `Bearer ${secreto}`) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const sb = supabaseAdmin();
  const { data: conf } = await sb.from("configuracion").select("valor").eq("clave", "reposicion_dias_aviso").maybeSingle();
  const dias = Number(conf?.valor ?? 3) || 3;
  const [repo, cuid] = await Promise.all([
    sb.rpc("reposiciones_para_avisar", { p_dias: dias }),
    sb.rpc("cuidados_para_avisar", { p_dias: dias }),
  ]);
  if (repo.error || cuid.error) return NextResponse.json({ error: (repo.error ?? cuid.error)!.message }, { status: 500 });

  let enviados = 0;
  type Repo = { user_id: string; mascota: string; id_producto: number; producto: string; dias_restantes: number };
  for (const r of (repo.data ?? []) as Repo[]) {
    const res = await avisarAUsuario(r.user_id, {
      titulo: `🐾 A ${r.mascota} se le termina el alimento`,
      cuerpo: `${r.producto} se termina ${cuando(r.dias_restantes)}. Tocá para pedirlo.`,
      url: `/?repetir=${r.id_producto}`,
    }).catch(() => ({ enviados: 0 }));
    enviados += res.enviados;
    await sb.from("eventos_crecimiento").insert({ tipo: "aviso_reposicion", user_id: r.user_id, id_producto: r.id_producto });
  }

  type Cuidado = { user_id: string; mascota: string; titulo: string; id_producto: number | null; dias_restantes: number };
  for (const c of (cuid.data ?? []) as Cuidado[]) {
    const res = await avisarAUsuario(c.user_id, {
      titulo: `🐾 ${c.titulo} de ${c.mascota}`,
      cuerpo: `Le toca ${cuando(c.dias_restantes)}.${c.id_producto ? " Tocá para pedirlo." : ""}`,
      url: c.id_producto ? `/?repetir=${c.id_producto}` : "/mascotas",
    }).catch(() => ({ enviados: 0 }));
    enviados += res.enviados;
    await sb.from("eventos_crecimiento").insert({ tipo: "aviso_cuidado", user_id: c.user_id, id_producto: c.id_producto });
  }
  return NextResponse.json({ alimento: (repo.data ?? []).length, cuidados: (cuid.data ?? []).length, enviados });
}
