import { NextRequest, NextResponse } from "next/server";
import { usuarioActual } from "@/lib/supabase/server";
import { buscarArchivos, listarCarpeta, listarHijos, obtenerCarpeta } from "@/lib/google-drive";

// Explorador de Drive para «Cargar comprobante»: lista carpetas y archivos, o busca por nombre.
// Solo lectura: no mueve ni borra nada en Drive.
export async function GET(req: NextRequest) {
  const { user, rol } = await usuarioActual();
  if (!user) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  if (rol !== "administrador") return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const q = (req.nextUrl.searchParams.get("q") ?? "").trim();
  const carpetaParam = (req.nextUrl.searchParams.get("carpeta") ?? "").trim();

  try {
    // Con texto, se busca en todo el Drive (los más nuevos primero).
    if (q) {
      const archivos = await buscarArchivos(q);
      return NextResponse.json({ modo: "buscar", archivos });
    }

    // Sin texto, se navega la carpeta pedida o la raíz configurada.
    // carpeta=root es «Mi unidad» (todo el Drive del administrador), para poder subir desde cualquier carpeta.
    const raiz = process.env.DRIVE_ROOT_FOLDER_ID ?? "";
    let id = carpetaParam || raiz;
    let carpeta = id === "root" ? { id: "root", name: "Mi unidad" } : id ? await obtenerCarpeta(id) : null;
    if (!carpeta) {
      const { carpetaId } = await listarCarpeta("Comprobantes Recibidos");
      id = carpetaId;
      carpeta = { id: carpetaId, name: "Comprobantes Recibidos" };
    }

    const { carpetas, archivos } = await listarHijos(id);
    return NextResponse.json({ modo: "carpeta", carpeta, carpetas, archivos });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "No se pudo leer Drive." }, { status: 502 });
  }
}
