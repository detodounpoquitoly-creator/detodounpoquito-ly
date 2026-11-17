import { NextResponse, type NextRequest } from "next/server";
import { usuarioActual } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { traerTodo } from "@/lib/supabase/todo";

// Backup semanal (cron de Vercel, ver vercel.json): exporta las tablas clave a un JSON
// en el bucket privado `backups` de Supabase Storage.
// - Vercel manda "Authorization: Bearer CRON_SECRET" si la variable esta configurada.
// - Tambien lo puede correr un administrador desde el panel (para probar o forzar uno).
const TABLAS = [
  "comprobantes_compra",
  "items_compra",
  "movimientos_cuenta_proveedor",
  "cuentas_proveedor",
  "productos",
  "precios",
  "historial_costos",
  "propuestas_compra",
  "ingresos_sin_confirmar",
  "configuracion",
] as const;

async function autorizado(req: NextRequest): Promise<boolean> {
  const secreto = process.env.CRON_SECRET;
  if (secreto && req.headers.get("authorization") === `Bearer ${secreto}`) return true;
  const { user, rol } = await usuarioActual();
  return !!user && rol === "administrador";
}

export async function GET(req: NextRequest) {
  if (!(await autorizado(req))) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const sb = supabaseAdmin();
  const datos: Record<string, unknown[]> = {};
  const conteos: Record<string, number> = {};

  for (const tabla of TABLAS) {
    const r = await traerTodo((a, b) => sb.from(tabla).select("*").range(a, b));
    if (r.error) return NextResponse.json({ error: `${tabla}: ${r.error.message}` }, { status: 500 });
    datos[tabla] = r.data ?? [];
    conteos[tabla] = (r.data ?? []).length;
  }

  const hoy = new Date().toLocaleDateString("en-CA", { timeZone: "America/Argentina/Buenos_Aires" });
  const path = `backup-${hoy}.json`;
  const json = JSON.stringify({ generado_en: new Date().toISOString(), generado_por: "cron backup semanal", tablas: conteos, datos });

  const up = await sb.storage.from("backups").upload(path, json, { contentType: "application/json", upsert: true });
  if (up.error) return NextResponse.json({ error: `Storage: ${up.error.message}` }, { status: 500 });

  await sb.from("auditoria").insert({
    modulo: "STOCK", accion: "BACKUP_SEMANAL",
    descripcion: `Backup semanal: ${path} (${Object.values(conteos).reduce((a, b) => a + b, 0)} filas)`,
    usuario_responsable: "cron",
  });

  return NextResponse.json({ ok: true, path, filas: conteos });
}
