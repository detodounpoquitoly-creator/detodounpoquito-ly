import { NextRequest, NextResponse } from "next/server";
import { usuarioActual } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

type Cuerpo = {
  id?: number;
  id_producto?: number;
  aroma?: string;
  nombre?: string;
  marca?: string | null;
  ean?: string | null;
  sku?: string | null;
  imagen_url?: string | null;
  cantidad?: number;
  tamano?: string;
};

function staff(rol: string | null): boolean {
  return rol === "administrador" || rol === "vendedor";
}

function texto(v: unknown, max = 200): string | null {
  const s = String(v ?? "").trim();
  return s ? s.slice(0, max) : null;
}

export async function GET() {
  const { user, rol } = await usuarioActual();
  if (!user) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  if (!staff(rol)) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const sb = supabaseAdmin();
  const [tarjetas, productos] = await Promise.all([
    sb.from("saphirus_catalogo")
      .select("id,id_producto,aroma,nombre,marca,ean,sku,imagen_url,cantidad,tamano,usuario_actualizacion,fecha_actualizacion")
      .order("nombre")
      .order("aroma"),
    sb.from("productos").select("id_producto,nombre,stock_actual,marca,codigo_ean,imagen_url").order("nombre").limit(2000),
  ]);
  if (tarjetas.error) {
    return NextResponse.json({ error: tarjetas.error.message, faltaMigracion: true }, { status: 500 });
  }
  const porId = new Map((productos.data ?? []).map((p) => [p.id_producto, p]));
  const cards = (tarjetas.data ?? []).map((t) => {
    const p = porId.get(t.id_producto);
    return {
      ...t,
      producto_nombre: p?.nombre || t.nombre,
      stock_actual: Number(p?.stock_actual || 0),
      imagen_url: t.imagen_url || p?.imagen_url || null,
    };
  });
  return NextResponse.json({ ok: true, tarjetas: cards, productos: productos.data ?? [] });
}

export async function POST(req: NextRequest) {
  const { user, rol, nombre } = await usuarioActual();
  if (!user) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  if (!staff(rol)) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const body = await req.json().catch(() => null) as Cuerpo | null;
  const idProducto = Number(body?.id_producto);
  const nombreTarjeta = texto(body?.nombre, 200);
  const aroma = texto(body?.aroma, 120);
  if (!Number.isInteger(idProducto) || idProducto <= 0 || !nombreTarjeta || !aroma) {
    return NextResponse.json({ error: "Faltan producto genérico, nombre o aroma" }, { status: 400 });
  }
  const cantidad = Number(body?.cantidad);
  if (!Number.isFinite(cantidad) || cantidad < 0) return NextResponse.json({ error: "Cantidad inválida" }, { status: 400 });

  const sb = supabaseAdmin();
  const { data, error } = await sb.from("saphirus_catalogo").insert({
    id_producto: idProducto,
    aroma,
    nombre: nombreTarjeta,
    marca: texto(body?.marca, 120),
    ean: texto(body?.ean, 60),
    sku: texto(body?.sku, 60),
    imagen_url: texto(body?.imagen_url, 2000),
    cantidad,
    tamano: texto(body?.tamano, 60) || "Único",
    usuario_actualizacion: (user.email || nombre || "staff").slice(0, 150),
    fecha_actualizacion: new Date().toISOString(),
  }).select("*").single();
  if (error) return NextResponse.json({ error: error.message, faltaMigracion: /relation .* does not exist/.test(error.message) }, { status: 500 });
  await sb.from("auditoria").insert({
    modulo: "STOCK",
    accion: "SAPHIRUS_CATALOGO_CREAR",
    descripcion: `Tarjeta nueva (${nombreTarjeta} · ${aroma}): cantidad ${cantidad}`,
    usuario_responsable: (user.email || nombre || "staff").slice(0, 150),
    datos_nuevos: data,
  });
  return NextResponse.json({ ok: true, tarjeta: data });
}

export async function PATCH(req: NextRequest) {
  const { user, rol, nombre } = await usuarioActual();
  if (!user) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  if (!staff(rol)) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const body = await req.json().catch(() => null) as Cuerpo | null;
  const id = Number(body?.id);
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: "Tarjeta inválida" }, { status: 400 });
  const cantidad = Number(body?.cantidad);
  if (!Number.isFinite(cantidad) || cantidad < 0) return NextResponse.json({ error: "Cantidad inválida" }, { status: 400 });
  const nombreTarjeta = texto(body?.nombre, 200);
  const aroma = texto(body?.aroma, 120);
  if (!nombreTarjeta || !aroma) return NextResponse.json({ error: "Faltan nombre o aroma" }, { status: 400 });

  const sb = supabaseAdmin();
  const { data, error } = await sb.from("saphirus_catalogo").update({
    aroma,
    nombre: nombreTarjeta,
    marca: texto(body?.marca, 120),
    ean: texto(body?.ean, 60),
    sku: texto(body?.sku, 60),
    imagen_url: texto(body?.imagen_url, 2000),
    cantidad,
    tamano: texto(body?.tamano, 60) || "Único",
    usuario_actualizacion: (user.email || nombre || "staff").slice(0, 150),
    fecha_actualizacion: new Date().toISOString(),
  }).eq("id", id).select("*").single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  await sb.from("auditoria").insert({
    modulo: "STOCK",
    accion: "SAPHIRUS_CATALOGO_EDITAR",
    descripcion: `Tarjeta ${id} (${nombreTarjeta} · ${aroma}): cantidad ${cantidad}`,
    usuario_responsable: (user.email || nombre || "staff").slice(0, 150),
    datos_nuevos: data,
  });
  return NextResponse.json({ ok: true, tarjeta: data });
}
