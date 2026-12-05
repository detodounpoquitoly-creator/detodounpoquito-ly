import { usuarioActual } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { puedeControl, validarCosto } from "@/lib/modos-panel";
import { recalcularCosto } from "@/lib/recalcular-costo";
import { simularControl } from "@/lib/control-costos";

// POST { id_producto, X, descPct, ivaPct, piibbPct, pivaPct, simular? | confirmado: true }
// simular → solo precios resultantes (sin margen). confirmado → escribe por recalcularCosto (mismo camino que el recálculo general).
export async function POST(req: Request) {
  const { user, rol } = await usuarioActual();
  if (!user) return Response.json({ error: "No autenticado" }, { status: 401 });
  if (!puedeControl(rol)) return Response.json({ error: "No autorizado" }, { status: 403 });
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!b) return Response.json({ error: "JSON inválido" }, { status: 400 });
  const id = Number(b.id_producto);
  if (!Number.isInteger(id) || id <= 0) return Response.json({ error: "Producto inválido" }, { status: 400 });
  const v = validarCosto(b);
  if (!v.ok) return Response.json({ error: v.error }, { status: 400 });
  if (b.simular === true) {
    const r = await simularControl(supabaseAdmin(), id, v.valor);
    return r ? Response.json({ ok: true, simulado: true, ...r }) : Response.json({ error: "Producto no encontrado" }, { status: 404 });
  }
  if (b.confirmado !== true) return Response.json({ error: "Falta confirmación explícita" }, { status: 400 });
  const res = await recalcularCosto(supabaseAdmin(), id, { X: v.valor.X, descPct: v.valor.descPct, ivaPct: v.valor.ivaPct, piibbPct: v.valor.piibbPct, pivaPct: v.valor.pivaPct }, user.email ?? user.id);
  if ("error" in res) return Response.json({ error: res.error }, { status: 500 });
  return Response.json(res);
}
