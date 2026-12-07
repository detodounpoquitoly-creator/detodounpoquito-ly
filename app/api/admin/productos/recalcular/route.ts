import { usuarioActual } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { calcular, IVA_DEFAULT } from "@/lib/calculos-costos";
import { propagarDependientes, recalcularCosto } from "@/lib/recalcular-costo";

// Recalcula el Total (Y) con la fórmula única y lo escribe en precios.costo_unitario.
// POST { id_producto, X, descPct, ivaPct, piibbPct, pivaPct }  →  graba Y.
// POST { simular: true, ... } → solo devuelve el cálculo, no escribe.
// Margen FUENTE ÚNICA: margenes_categoria (nunca precios.margen_publico).
// Si el producto tiene hijos (id_producto_padre), los recalcula desde el Total del padre (Y/contenido×fracción).
// La fórmula vive en lib/recalcular-costo.ts (la usa también la confirmación de listas).
export async function POST(req: Request) {
  const { user, rol, permisos } = await usuarioActual();
  if (!user) return Response.json({ error: "No autenticado" }, { status: 401 });
  // Administrador, o vendedor con el permiso de costos (la grilla de Productos ya exige productos.costos para editar el costo).
  if (rol !== "administrador" && !(rol === "vendedor" && permisos.includes("productos.costos"))) return Response.json({ error: "No autorizado" }, { status: 403 });
  const b = await req.json().catch(() => null) as Record<string, unknown> | null;
  if (!b) return Response.json({ error: "JSON inválido" }, { status: 400 });
  const id = Number(b.id_producto);
  if (!Number.isInteger(id) || id <= 0) return Response.json({ error: "Producto inválido" }, { status: 400 });

  // Solo propagar a hijos y recetas (sin cambiar el costo del producto ni los precios): lo usan el formulario de edición, el cambio de cantidad y las listas.
  if (b.solo_dependientes === true) {
    const hijos = await propagarDependientes(supabaseAdmin(), id, false);
    return Response.json({ ok: true, hijos });
  }

  const ivaPct = b.ivaPct == null || b.ivaPct === "" ? IVA_DEFAULT : Number(b.ivaPct);
  const entrada = { X: Number(b.X) || 0, descPct: Number(b.descPct) || 0, desc2Pct: Number(b.desc2Pct) || 0, desc3Pct: Number(b.desc3Pct) || 0,
    ivaPct, piibbPct: Number(b.piibbPct) || 0, pivaPct: Number(b.pivaPct) || 0 };

  if (b.simular === true) return Response.json({ ok: true, simulado: true, ...calcular(entrada) });

  const res = await recalcularCosto(supabaseAdmin(), id, entrada, user.email ?? user.id);
  if ("error" in res) return Response.json({ error: res.error }, { status: 500 });
  return Response.json(res);
}
