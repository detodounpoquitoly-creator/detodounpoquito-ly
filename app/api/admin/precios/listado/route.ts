import { NextResponse } from "next/server";
import { usuarioActual } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";

// Listado que usa /panel/gestor-precios. Antes faltaba: la pantalla pedia
// /api/admin/precios/listado y recibia 404, por eso "no hacia nada".
export async function GET() {
  const { user, rol } = await usuarioActual();
  if (!user) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  if (rol !== "administrador") return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const sb = supabaseAdmin();
  type Prod = { id_producto: number; codigo_interno: string | null; nombre: string; estado: string };
  type Precio = { id_producto: number; precio_publico: number | null; margen_publico: number | null; fecha_actualizacion: string | null };

  const prods: Prod[] = [];
  const precios: Precio[] = [];
  for (let a = 0; ; a += 1000) {
    const [p, pr] = await Promise.all([
      sb.from("productos").select("id_producto,codigo_interno,nombre,estado").order("id_producto").range(a, a + 999),
      a === 0 ? sb.from("precios").select("id_producto,precio_publico,margen_publico,fecha_actualizacion").order("id_producto").range(a, a + 999) : Promise.resolve(null),
    ]);
    if (p.error) return NextResponse.json({ error: p.error.message }, { status: 500 });
    prods.push(...(p.data ?? [] as Prod[]));
    if (pr?.data) precios.push(...(pr.data as Precio[]));
    if ((p.data ?? []).length < 1000) break;
  }
  const precioDe = new Map(precios.map((x) => [x.id_producto, x]));
  const productos = prods.map((p) => {
    const pr = precioDe.get(p.id_producto);
    return {
      id_producto: p.id_producto,
      codigo_interno: p.codigo_interno ?? "",
      nombre: p.nombre,
      estado: p.estado,
      precio_publico: Number(pr?.precio_publico ?? 0),
      margen_publico: Number(pr?.margen_publico ?? 0),
      fecha_actualizacion: pr?.fecha_actualizacion ?? null,
    };
  });
  return NextResponse.json({ total: productos.length, productos });
}
