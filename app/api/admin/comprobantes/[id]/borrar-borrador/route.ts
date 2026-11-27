import { NextRequest, NextResponse } from "next/server";
import { usuarioActual } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";

// Borra un BORRADOR creado desde Carga de documentos: renglones, imagen del bucket
// y marca el archivo como procesado para que el OCR no lo vuelva a traer.
// NUNCA toca el archivo original en Drive.
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { user, rol, nombre } = await usuarioActual();
  if (!user) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  if (rol !== "administrador") return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const { id } = await params;
  const idComp = parseInt(id);
  if (!idComp) return NextResponse.json({ error: "Comprobante inválido" }, { status: 400 });

  const admin = supabaseAdmin();
  const { data: comp, error: eComp } = await admin.from("comprobantes_compra")
    .select("id_comprobante,estado,imagen_path,id_archivo_drive,numero_comprobante").eq("id_comprobante", idComp).maybeSingle();
  if (eComp) return NextResponse.json({ error: eComp.message }, { status: 500 });
  if (!comp) return NextResponse.json({ error: "Comprobante no encontrado" }, { status: 404 });
  if (comp.estado !== "BORRADOR") {
    return NextResponse.json({ error: "Solo se pueden borrar borradores. Los comprobantes cargados/aprobados se corrigen desde la grilla." }, { status: 409 });
  }

  // Borrado único: borrar_comprobante (renglones, stock, cuenta corriente, avisos y auditoría en una transacción).
  const { error: eDel } = await admin.rpc("borrar_comprobante", { p_id: idComp, p_usuario: (nombre || user.email || "admin").slice(0, 150) });
  if (eDel) return NextResponse.json({ error: eDel.message }, { status: 500 });

  // La RPC deja el archivo en 'revision': un borrador se marca 'procesado' para que el OCR no lo vuelva a traer.
  if (comp.id_archivo_drive) {
    const { data: arch } = await admin.from("archivos_procesados")
      .select("id_archivo_drive").eq("id_archivo_drive", comp.id_archivo_drive).maybeSingle();
    if (arch) {
      await admin.from("archivos_procesados").update({ estado: "procesado", id_comprobante: null })
        .eq("id_archivo_drive", comp.id_archivo_drive);
    } else {
      await admin.from("archivos_procesados").insert({
        id_archivo_drive: comp.id_archivo_drive, estado: "procesado", nombre: "Borrador borrado desde Carga de documentos",
      });
    }
  }
  if (comp.imagen_path) {
    await admin.storage.from("comprobantes").remove([comp.imagen_path]);
  }
  return NextResponse.json({ ok: true });
}
