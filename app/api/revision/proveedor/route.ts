import { createClient } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { usuarioActual } from "@/lib/supabase/server";

const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);

// POST /api/revision/proveedor
// body: { id_archivo_drive, razon_social, cuit }
// Crea el proveedor (CUIT con guiones, estado ACTIVO) y lo asigna al archivo en revisión. Si el CUIT ya existe, lo reutiliza.
export async function POST(req: NextRequest) {
  const { user, rol } = await usuarioActual();
  if (!user) return NextResponse.json({ error: "Sin sesión" }, { status: 401 });
  if (rol !== "administrador") return NextResponse.json({ error: "Sin permisos" }, { status: 403 });

  const b = (await req.json().catch(() => ({}))) as { id_archivo_drive?: string; razon_social?: string; cuit?: string };
  const razon = (b.razon_social ?? "").trim();
  const digitos = (b.cuit ?? "").replace(/\D/g, "");
  if (!b.id_archivo_drive) return NextResponse.json({ error: "Falta el archivo" }, { status: 400 });
  if (razon.length < 2) return NextResponse.json({ error: "Razón social inválida" }, { status: 400 });
  if (digitos.length !== 11) return NextResponse.json({ error: "El CUIT debe tener 11 dígitos" }, { status: 400 });
  const cuit = `${digitos.slice(0, 2)}-${digitos.slice(2, 10)}-${digitos.slice(10)}`;

  const { data: todos, error: eBus } = await supabase.from("proveedores").select("id_proveedor, cuit").not("cuit", "is", null);
  if (eBus) return NextResponse.json({ error: eBus.message }, { status: 500 });
  let id = todos?.find((p) => String(p.cuit).replace(/\D/g, "") === digitos)?.id_proveedor as number | undefined;

  if (!id) {
    const { data, error } = await supabase.from("proveedores").insert({ razon_social: razon, cuit, estado: "ACTIVO" }).select("id_proveedor").single();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    id = data.id_proveedor as number;
  }

  const { error: eArch } = await supabase.from("archivos_procesados").update({ id_proveedor: id }).eq("id_archivo_drive", b.id_archivo_drive);
  if (eArch) return NextResponse.json({ error: eArch.message }, { status: 500 });
  return NextResponse.json({ ok: true, id_proveedor: id, cuit });
}
