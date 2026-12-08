import { NextRequest, NextResponse } from "next/server";
import { usuarioActual } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { buscarArchivos, listarCarpeta, listarHijos, obtenerCarpeta } from "@/lib/google-drive";

// Marca cada archivo de Drive que ya tiene comprobante (mismo id_archivo_drive) para verlo antes de elegir.
async function marcarCargados<T extends { id: string }>(archivos: T[]) {
  const ids = archivos.map((a) => a.id);
  if (!ids.length) return archivos;
  const { data } = await supabaseAdmin().from("comprobantes_compra")
    .select("id_archivo_drive,id_comprobante,estado").in("id_archivo_drive", ids);
  const usados = new Map((data ?? []).map((u) => [u.id_archivo_drive, { id_comprobante: u.id_comprobante, estado: u.estado }]));
  return archivos.map((a) => ({ ...a, ya_cargado: usados.get(a.id) ?? null }));
}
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
      return NextResponse.json({ modo: "buscar", archivos: await marcarCargados(archivos) });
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
    return NextResponse.json({ modo: "carpeta", carpeta, carpetas, archivos: await marcarCargados(archivos) });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "No se pudo leer Drive." }, { status: 502 });
  }
}
