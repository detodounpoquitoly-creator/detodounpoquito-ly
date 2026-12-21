import { NextRequest, NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { camposCarga } from "@/lib/efectos-carga";
import { usuarioActual } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { descargarArchivo, metadatosArchivo } from "@/lib/google-drive";

// Crea un BORRADOR de comprobante a partir de un archivo que ya está en Drive.
// Baja el archivo, lo copia al bucket privado y lo deja listo para completar (igual que la cámara o el archivo).
// Nunca mueve ni borra el original de Drive.
const MAX = 10 * 1024 * 1024;
const TIPOS: Record<string, string> = {
  "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "application/pdf": "pdf",
};

export async function POST(req: NextRequest) {
  const { user, rol, nombre } = await usuarioActual();
  if (!user) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  if (rol !== "administrador") return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const body = (await req.json().catch(() => null)) as { id_proveedor?: number; id_archivo_drive?: string } | null;
  const idProveedor = Number(body?.id_proveedor);
  if (!Number.isInteger(idProveedor) || idProveedor <= 0) return NextResponse.json({ error: "Elegí un proveedor" }, { status: 400 });
  const idArchivo = typeof body?.id_archivo_drive === "string" ? body.id_archivo_drive.trim() : "";
  if (!idArchivo) return NextResponse.json({ error: "Falta el archivo de Drive" }, { status: 400 });

  const admin = supabaseAdmin();

  // Si ese archivo ya tiene comprobante, se devuelve el existente para no duplicar.
  const { data: existente } = await admin.from("comprobantes_compra")
    .select("id_comprobante,estado").eq("id_archivo_drive", idArchivo).limit(1).maybeSingle();
  if (existente?.id_comprobante) {
    return NextResponse.json({ id_comprobante: existente.id_comprobante, existente: true, estado: existente.estado });
  }

  try {
    const meta = await metadatosArchivo(idArchivo);
    if (!meta) return NextResponse.json({ error: "No encontré el archivo en Drive." }, { status: 404 });

    const ext = TIPOS[meta.mimeType];
    if (!ext) return NextResponse.json({ error: "Solo se pueden cargar JPG, PNG, WEBP o PDF." }, { status: 415 });
    if (meta.size && Number(meta.size) > MAX) return NextResponse.json({ error: "El archivo supera los 10 MB." }, { status: 413 });

    const bytes = await descargarArchivo(idArchivo);
    if (bytes.byteLength > MAX) return NextResponse.json({ error: "El archivo supera los 10 MB." }, { status: 413 });

    // Mismo archivo ya cargado con otro id de Drive (copia/renombrado): se abre el comprobante existente.
    const hash = createHash("sha256").update(Buffer.from(bytes)).digest("hex");
    const { data: porHash, error: eHash } = await admin.from("comprobantes_compra")
      .select("id_comprobante,estado").eq("hash_archivo", hash).limit(1).maybeSingle();
    if (!eHash && porHash?.id_comprobante) {
      return NextResponse.json({ id_comprobante: porHash.id_comprobante, existente: true, estado: porHash.estado });
    }

    const ahora = new Date();
    const path = `${ahora.getFullYear()}/${crypto.randomUUID()}.${ext}`;
    const up = await admin.storage.from("comprobantes")
      .upload(path, new Uint8Array(bytes), { contentType: meta.mimeType, upsert: false });
    if (up.error) return NextResponse.json({ error: up.error.message }, { status: 500 });

    const hoy = ahora.toLocaleDateString("en-CA", { timeZone: "America/Argentina/Buenos_Aires" });
    const base = {
      id_proveedor: idProveedor,
      tipo_comprobante: "FACTURA_A",
      numero_comprobante: `BORRADOR-${Date.now()}`,
      fecha_comprobante: hoy,
      estado: "BORRADOR",
      usuario_responsable: (nombre || user.email || "admin").slice(0, 150),
      imagen_path: path,
      id_archivo_drive: idArchivo,
      hash_archivo: hash,
      ...(camposCarga(body) ?? {}),
    };
    let ins = await admin.from("comprobantes_compra").insert(base).select("id_comprobante").single();
    // Tolerancia si falta una columna nueva en algún entorno (el archivo igual queda subido):
    // primero se saca el hash, después el id de Drive.
    const sinColumna = (e: { code?: string } | null) => e?.code === "42703" || e?.code === "PGRST204";
    if (sinColumna(ins.error)) {
      const { hash_archivo: _h, ...sinHash } = base;
      ins = await admin.from("comprobantes_compra").insert(sinHash).select("id_comprobante").single();
    }
    if (sinColumna(ins.error)) {
      const { hash_archivo: _h, id_archivo_drive: _d, ...sinNuevas } = base;
      ins = await admin.from("comprobantes_compra").insert(sinNuevas).select("id_comprobante").single();
    }
    if (ins.error) {
      await admin.storage.from("comprobantes").remove([path]);
      return NextResponse.json({ error: ins.error.message }, { status: 500 });
    }

    const idComp = ins.data.id_comprobante;
    // Marca el archivo en revisión para que el ciclo de Drive no lo vuelva a procesar (no duplica).
    // tipo_documento es obligatorio: acá todavía no se leyó, así que va "otro" hasta completarlo.
    await admin.from("archivos_procesados").upsert({
      id_archivo_drive: idArchivo, nombre: meta.name, tipo_documento: "otro", estado: "revision",
      id_proveedor: idProveedor, id_comprobante: idComp,
    }, { onConflict: "id_archivo_drive" });

    return NextResponse.json({ id_comprobante: idComp });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "No se pudo traer el archivo de Drive." }, { status: 502 });
  }
}
