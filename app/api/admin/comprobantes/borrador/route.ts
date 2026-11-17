import { NextRequest, NextResponse } from "next/server";
import { usuarioActual } from "@/lib/supabase/server";

// Crea un comprobante en estado BORRADOR con la imagen ya subida.
// El número provisorio se reemplaza en la pantalla unificada antes de aprobar.
export async function POST(req: NextRequest) {
  const { user, rol, sb, nombre } = await usuarioActual();
  if (!user) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  if (rol !== "administrador") return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const body = await req.json().catch(() => null) as { id_proveedor?: number; imagen_path?: string } | null;
  const idProveedor = Number(body?.id_proveedor);
  if (!Number.isInteger(idProveedor) || idProveedor <= 0) return NextResponse.json({ error: "Elegí un proveedor" }, { status: 400 });

  const hoy = new Date().toLocaleDateString("en-CA", { timeZone: "America/Argentina/Buenos_Aires" });
  const base = {
    id_proveedor: idProveedor,
    tipo_comprobante: "FACTURA_A",
    numero_comprobante: `BORRADOR-${Date.now()}`,
    fecha_comprobante: hoy,
    estado: "BORRADOR",
    usuario_responsable: (nombre || user.email || "admin").slice(0, 150),
  };

  const conImagen = body?.imagen_path ? { ...base, imagen_path: body.imagen_path } : base;
  let ins = await sb.from("comprobantes_compra").insert(conImagen).select("id_comprobante").single();
  if (ins.error?.code === "42703" || ins.error?.code === "PGRST204") {
    ins = await sb.from("comprobantes_compra").insert(base).select("id_comprobante").single();
  }
  if (ins.error) return NextResponse.json({ error: ins.error.message }, { status: 500 });

  return NextResponse.json({ id_comprobante: ins.data.id_comprobante });
}
