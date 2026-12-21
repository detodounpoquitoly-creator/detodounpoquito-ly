import { NextRequest, NextResponse } from "next/server";
import { usuarioActual } from "@/lib/supabase/server";
import { camposCarga } from "@/lib/efectos-carga";

// Crea un comprobante en estado BORRADOR con la imagen ya subida.
// El número provisorio se reemplaza en la pantalla unificada antes de aprobar.
export async function POST(req: NextRequest) {
  const { user, rol, sb, nombre } = await usuarioActual();
  if (!user) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  if (rol !== "administrador") return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const body = await req.json().catch(() => null) as { id_proveedor?: number; imagen_path?: string; hash_archivo?: string } | null;
  // Tipo y efectos elegidos en la carga (opcional): si vienen, mandan sobre la lectura automática.
  const elegidos = camposCarga(body);
  const idProveedor = Number(body?.id_proveedor);
  if (!Number.isInteger(idProveedor) || idProveedor <= 0) return NextResponse.json({ error: "Elegí un proveedor" }, { status: 400 });
  const hash = typeof body?.hash_archivo === "string" && /^[a-f0-9]{64}$/i.test(body.hash_archivo) ? body.hash_archivo.toLowerCase() : null;

  const hoy = new Date().toLocaleDateString("en-CA", { timeZone: "America/Argentina/Buenos_Aires" });
  const base = {
    id_proveedor: idProveedor,
    tipo_comprobante: "FACTURA_A",
    numero_comprobante: `BORRADOR-${Date.now()}`,
    fecha_comprobante: hoy,
    estado: "BORRADOR",
    usuario_responsable: (nombre || user.email || "admin").slice(0, 150),
    ...(elegidos ?? {}),
  };

  // Se agregan imagen y hash si vinieron; si la base todavía no tiene alguna columna, se saca
  // solo esa (nunca se pierde la imagen por culpa del hash).
  const payload: Record<string, unknown> = { ...base };
  if (body?.imagen_path) payload.imagen_path = body.imagen_path;
  if (hash) payload.hash_archivo = hash;
  let ins = await sb.from("comprobantes_compra").insert(payload).select("id_comprobante").single();
  if ((ins.error?.code === "42703" || ins.error?.code === "PGRST204") && "hash_archivo" in payload) {
    delete payload.hash_archivo;
    ins = await sb.from("comprobantes_compra").insert(payload).select("id_comprobante").single();
  }
  if ((ins.error?.code === "42703" || ins.error?.code === "PGRST204") && "imagen_path" in payload) {
    delete payload.imagen_path;
    ins = await sb.from("comprobantes_compra").insert(payload).select("id_comprobante").single();
  }
  if (ins.error) return NextResponse.json({ error: ins.error.message }, { status: 500 });

  return NextResponse.json({ id_comprobante: ins.data.id_comprobante });
}
