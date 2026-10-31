import { NextResponse } from "next/server";
import { usuarioActual } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";

async function permitido() {
  const u = await usuarioActual();
  if (!u.user || (u.rol !== "administrador" && !(u.rol === "vendedor" && (u.permisos.includes("productos") || u.permisos.includes("ofertas"))))) return null;
  return u;
}

export async function GET() {
  if (!(await permitido())) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const { data } = await supabaseAdmin().from("catalogos_envio").select("id,lista,etiqueta,creado_por,creado_en,vence_en,abierto_en,pedidos").order("creado_en", { ascending: false }).limit(20);
  return NextResponse.json({ catalogos: data ?? [] });
}

export async function POST(req: Request) {
  const u = await permitido();
  if (!u) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const b = await req.json().catch(() => ({}));
  if (!["publico", "reventa"].includes(b.lista)) return NextResponse.json({ error: "Elegí público o reventa" }, { status: 400 });
  if (b.lista === "reventa" && u.rol !== "administrador") return NextResponse.json({ error: "El catálogo de reventa lo crea solo el administrador" }, { status: 403 });
  const { data, error } = await supabaseAdmin().from("catalogos_envio").insert({
    lista: b.lista, titulo: String(b.titulo ?? "").slice(0, 120) || null, texto: String(b.texto ?? "").slice(0, 400) || null,
    etiqueta: String(b.etiqueta ?? "").slice(0, 80) || null, creado_por: u.nombre ?? u.user!.email,
  }).select("id,vence_en").single();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json(data);
}
