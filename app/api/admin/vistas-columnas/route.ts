import { NextRequest, NextResponse } from "next/server";
import { usuarioActual } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { CATALOGOS, claveConfig, TABLAS, type Tabla } from "@/lib/vistas-columnas";

function esTabla(v: string | null): v is Tabla {
  return !!v && (TABLAS as readonly string[]).includes(v);
}

// Columnas habilitadas para una vista. Si no hay configuración, TODO APAGADO (Ly).
export async function GET(req: NextRequest) {
  const { user, rol } = await usuarioActual();
  if (!user) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  if (rol !== "administrador") return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const tabla = new URL(req.url).searchParams.get("tabla");
  if (!esTabla(tabla)) return NextResponse.json({ error: "Tabla inválida" }, { status: 400 });
  const { data, error } = await supabaseAdmin().from("configuracion").select("valor").eq("clave", claveConfig(tabla)).maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  let columnas: string[] = [];
  try { columnas = JSON.parse(data?.valor ?? "[]"); } catch { columnas = []; }
  // Se filtran contra el catálogo para no mostrar claves viejas.
  const validas = new Set(CATALOGOS[tabla].map((c) => c.key));
  return NextResponse.json({ columnas: (Array.isArray(columnas) ? columnas : []).filter((k) => validas.has(k)) });
}

export async function PUT(req: NextRequest) {
  const { user, rol, nombre } = await usuarioActual();
  if (!user) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  if (rol !== "administrador") return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const body = await req.json().catch(() => null) as { tabla?: string; columnas?: unknown } | null;
  const tabla = body?.tabla;
  if (!body || !tabla || !esTabla(tabla) || !Array.isArray(body.columnas)) {
    return NextResponse.json({ error: "Pedido inválido" }, { status: 400 });
  }
  const validas = new Set<string>(CATALOGOS[tabla].map((c: { key: string }) => c.key));
  const columnas = body.columnas.filter((k): k is string => typeof k === "string" && validas.has(k));
  const { error } = await supabaseAdmin().from("configuracion").upsert(
    { clave: claveConfig(tabla), valor: JSON.stringify(columnas), actualizado_en: new Date().toISOString() },
    { onConflict: "clave" }
  );
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  await supabaseAdmin().from("auditoria").insert({
    modulo: "Panel", accion: "CONFIG_VISTAS_COLUMNAS", descripcion: `${body.tabla}: ${columnas.length} columnas`,
    usuario_responsable: (nombre || user.email || "admin").slice(0, 150),
  });
  return NextResponse.json({ ok: true, columnas });
}
