import { supabaseCatalogo } from "@/lib/supabase/publico";
import { usuarioActual } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { puede } from "@/lib/permisos";
import { avisarATodos } from "@/lib/push";

const money = (n: number) => n.toLocaleString("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 });

// Se llama al crear una oferta desde el panel. Solo administrador o vendedor con acceso a Ofertas.
export async function POST(req: Request) {
  const { user, rol, permisos } = await usuarioActual();
  if (!user || !puede(rol, permisos, "ofertas")) return Response.json({ error: "Sin permiso" }, { status: 403 });

  const { id_oferta } = ((await req.json().catch(() => ({}))) ?? {}) as { id_oferta?: number };
  if (!id_oferta) return Response.json({ error: "Falta la oferta" }, { status: 400 });

  const sb = supabaseAdmin();
  const { data: of } = await sb.from("ofertas").select("id_producto,precio_oferta").eq("id_oferta", id_oferta).maybeSingle();
  if (!of) return Response.json({ error: "Oferta no encontrada" }, { status: 404 });
  const { data: prod } = await supabaseCatalogo().from("catalogo_web").select("nombre").eq("id_producto", of.id_producto).maybeSingle();

  const res = await avisarATodos({
    titulo: "Nueva oferta en De Todo Un Poquito",
    cuerpo: `${prod?.nombre ?? "Producto"}: ${money(Number(of.precio_oferta))}`,
    url: `/?p=${of.id_producto}`,
  });
  return Response.json(res);
}
