import { NextRequest, NextResponse } from "next/server";
import { usuarioActual } from "@/lib/supabase/server";
import { descargarArchivo, listarHijos } from "@/lib/google-drive";

// IDs de carpetas de Drive (no son secretos). Mismo criterio que /panel/proveedores-vista.
const CARPETA_PROVEEDORES = "1nWyhew24-ncPnjTNdFjL24IkuRBl-C0N";

const norm = (s: string) => s.normalize("NFD").replace(/[^a-z0-9]/g, "").toLowerCase();
function coincide(carpeta: string, razon: string) {
  const c = norm(carpeta), r = norm(razon);
  return c === r || (c.length >= 4 && (r.includes(c) || c.includes(r)));
}

// GET /api/admin/listas/archivos?proveedor=<id>
// Devuelve los CSV ya escaneados por el OCR (output <nombre>Ocr.csv) de la carpeta
// Proveedores/<proveedor>/Listas, con su contenido, para cargarlos sin subir nada.
export async function GET(req: NextRequest) {
  const { user, rol, sb } = await usuarioActual();
  if (!user) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  if (rol !== "administrador") return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const idProv = Number(new URL(req.url).searchParams.get("proveedor"));
  if (!Number.isInteger(idProv) || idProv <= 0) return NextResponse.json({ error: "Proveedor inválido" }, { status: 400 });
  const { data: prov } = await sb.from("proveedores").select("id_proveedor,razon_social").eq("id_proveedor", idProv).maybeSingle();
  if (!prov) return NextResponse.json({ error: "Proveedor inexistente" }, { status: 404 });

  try {
    const raiz = await listarHijos(CARPETA_PROVEEDORES);
    const carpetaProv = raiz.carpetas.find((c) => coincide(c.name, prov.razon_social));
    if (!carpetaProv) return NextResponse.json({ archivos: [], aviso: `No hay carpeta de "${prov.razon_social}" en Drive (Proveedores).` });
    const hijos = await listarHijos(carpetaProv.id);
    const listas = hijos.carpetas.find((c) => norm(c.name).includes("lista"));
    if (!listas) return NextResponse.json({ archivos: [], aviso: `La carpeta de ${prov.razon_social} no tiene subcarpeta Listas.` });
    const contenido = await listarHijos(listas.id);
    const csvs = contenido.archivos
      .filter((a) => /\.csv$/i.test(a.name))
      .sort((a, b) => String(b.modifiedTime ?? "").localeCompare(String(a.modifiedTime ?? "")))
      .slice(0, 8);
    const archivos = await Promise.all(csvs.map(async (a) => {
      try {
        const buf = await descargarArchivo(a.id);
        const texto = new TextDecoder("utf-8", { fatal: false }).decode(buf).replace(/^\uFEFF/, "");
        return { id: a.id, nombre: a.name, modificado: a.modifiedTime ?? null, contenido: texto.slice(0, 2_000_000) };
      } catch {
        return { id: a.id, nombre: a.name, modificado: a.modifiedTime ?? null, contenido: null, error: "No se pudo leer" };
      }
    }));
    return NextResponse.json({ archivos, carpeta: listas.name });
  } catch (e) {
    return NextResponse.json({ error: "La web no puede leer Drive directamente. Elegí el CSV escaneado desde tu carpeta local con el botón del modal." }, { status: 502 });
  }
}
