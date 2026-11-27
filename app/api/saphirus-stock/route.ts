import { NextRequest, NextResponse } from "next/server";
import { usuarioActual } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { enriquecerSaphirus, leerSaphirus, resumenSaphirus, type DetalleSaphirus, type ResumenSaphirus } from "@/lib/saphirus-stock";

export const dynamic = "force-dynamic";

const ACCIONES = {
  PENDIENTE: "SAPHIRUS_CATALOGO_PENDIENTE",
  APROBANDO: "SAPHIRUS_CATALOGO_APROBANDO",
  APROBADO: "SAPHIRUS_CATALOGO_APROBADO",
  PARCIAL: "SAPHIRUS_CATALOGO_PARCIAL",
  RECHAZADO: "SAPHIRUS_CATALOGO_RECHAZADO",
} as const;

type DatosImportacion = {
  archivo: string;
  usuario_email: string;
  detalle: DetalleSaphirus[];
  resumen: ResumenSaphirus;
  aprobacion?: {
    por: string;
    fecha: string;
    aplicados: number;
    errores: string[];
    nota?: string;
  };
  rechazo?: { por: string; fecha: string; nota: string };
};

function estadoDe(accion: string): keyof typeof ACCIONES {
  if (accion === ACCIONES.APROBANDO) return "APROBANDO";
  if (accion === ACCIONES.APROBADO) return "APROBADO";
  if (accion === ACCIONES.PARCIAL) return "PARCIAL";
  if (accion === ACCIONES.RECHAZADO) return "RECHAZADO";
  return "PENDIENTE";
}

function staff(rol: string | null): boolean {
  return rol === "administrador" || rol === "vendedor";
}

async function productosDe(ids: number[]) {
  const sb = supabaseAdmin();
  const out: Array<{ id_producto: number; nombre: string; stock_actual: number; estado: string; imagen_url: string | null }> = [];
  for (let i = 0; i < ids.length; i += 200) {
    const tanda = ids.slice(i, i + 200);
    const { data, error } = await sb.from("productos").select("id_producto,nombre,stock_actual,estado,imagen_url").in("id_producto", tanda);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
  }
  return out;
}

export async function GET(req: NextRequest) {
  const { user, rol } = await usuarioActual();
  if (!user) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  if (!staff(rol)) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const sb = supabaseAdmin();
  const id = Number(req.nextUrl.searchParams.get("id") || 0);
  if (id > 0) {
    const { data, error } = await sb.from("auditoria").select("*").eq("id_auditoria", id).maybeSingle();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    if (!data) return NextResponse.json({ error: "Importación no encontrada" }, { status: 404 });
    const datos = data.datos_nuevos as unknown as DatosImportacion | null;
    if (!datos || !String(data.accion).startsWith("SAPHIRUS_CATALOGO_")) {
      return NextResponse.json({ error: "No es una importación de Saphirus/Walker" }, { status: 404 });
    }
    if (rol !== "administrador" && datos.usuario_email !== user.email) {
      return NextResponse.json({ error: "No autorizado" }, { status: 403 });
    }
    const ids = [...new Set(datos.detalle.map((f) => f.id_producto).filter((x): x is number => !!x))];
    const actuales = new Map((await productosDe(ids)).map((p) => [p.id_producto, p]));
    const detalleActual = datos.detalle.map((f) => {
      const p = f.id_producto ? actuales.get(f.id_producto) : undefined;
      if (!f.valida) return { ...f, nombre_producto: p?.nombre || f.nombre_producto, stock_actual: p?.stock_actual ?? f.stock_actual, estado_producto: p?.estado || f.estado_producto, imagen_url: p?.imagen_url ?? f.imagen_url };
      if (!p) return { ...f, valida: false, motivo: "El producto genérico ya no existe" };
      if (p.estado !== "ACTIVO") return { ...f, valida: false, motivo: `El producto está ${p.estado}`, nombre_producto: p.nombre, stock_actual: p.stock_actual, estado_producto: p.estado, imagen_url: p.imagen_url };
      return { ...f, nombre_producto: p.nombre, stock_actual: p.stock_actual, estado_producto: p.estado, imagen_url: p.imagen_url };
    });
    return NextResponse.json({
      ok: true,
      importacion: {
        id: data.id_auditoria,
        estado: estadoDe(data.accion),
        archivo: datos.archivo,
        usuario: data.usuario_responsable,
        fecha: data.fecha_registro,
        resumen: resumenSaphirus(detalleActual),
        detalle: detalleActual,
        aprobacion: datos.aprobacion,
        rechazo: datos.rechazo,
      },
    });
  }

  let query = sb.from("auditoria")
    .select("id_auditoria,accion,descripcion,usuario_responsable,fecha_registro,datos_nuevos")
    .in("accion", Object.values(ACCIONES))
    .order("fecha_registro", { ascending: false })
    .limit(30);
  if (rol !== "administrador") query = query.eq("usuario_responsable", user.email || "");

  const { data, error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const importaciones = (data ?? []).map((r) => {
    const d = r.datos_nuevos as unknown as DatosImportacion | null;
    return {
      id: r.id_auditoria,
      estado: estadoDe(r.accion),
      archivo: d?.archivo || r.descripcion,
      usuario: r.usuario_responsable,
      fecha: r.fecha_registro,
      resumen: d?.resumen || { filas: 0, validas: 0, invalidas: 0, unidades: 0 },
    };
  });
  return NextResponse.json({ ok: true, importaciones });
}

export async function POST(req: NextRequest) {
  const { user, rol } = await usuarioActual();
  if (!user) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  if (!staff(rol)) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const body = await req.json().catch(() => null) as { archivo?: string; contenido?: string; detalle?: Array<Record<string, unknown>> } | null;
  const archivo = String(body?.archivo || "catalogo.csv").slice(0, 180);
  const contenido = String(body?.contenido || "");
  const detalleRaw = Array.isArray(body?.detalle)
    ? body.detalle.map((f) => ({
      id_web: f.id_producto,
      marca: f.marca,
      familia: f.familia,
      producto: f.producto,
      tamaño: f.tamaño,
      cantidad: f.cantidad,
    }))
    : null;
  if (!contenido && !detalleRaw) return NextResponse.json({ error: "Falta el archivo" }, { status: 400 });

  let lectura;
  try {
    lectura = detalleRaw?.length ? leerSaphirus(JSON.stringify({ stock: detalleRaw })) : leerSaphirus(contenido);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "No se pudo leer el catálogo" }, { status: 400 });
  }
  if (!lectura.detalle.length) return NextResponse.json({ error: "El catálogo no tiene filas" }, { status: 400 });

  const ids = [...new Set(lectura.detalle.map((f) => f.id_producto).filter((x): x is number => !!x))];
  let productos;
  try {
    productos = await productosDe(ids);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "No se pudieron consultar los productos" }, { status: 500 });
  }
  const detalle = enriquecerSaphirus(lectura.detalle, productos);
  const resumen = resumenSaphirus(detalle);
  if (!resumen.validas) return NextResponse.json({ error: "No hay productos válidos para enviar a aprobación", detalle, resumen }, { status: 400 });

  const datos: DatosImportacion = {
    archivo,
    usuario_email: user.email || "",
    detalle,
    resumen,
  };
  const sb = supabaseAdmin();
  const { data, error } = await sb.from("auditoria").insert({
    modulo: "STOCK",
    accion: ACCIONES.PENDIENTE,
    descripcion: `Catálogo Saphirus/Walker pendiente: ${archivo} · ${resumen.validas} productos · ${resumen.unidades} unidades`,
    usuario_responsable: (user.email || "staff").slice(0, 150),
    datos_nuevos: datos,
  }).select("id_auditoria").single();
  if (error || !data) return NextResponse.json({ error: error?.message || "No se pudo registrar la importación" }, { status: 500 });

  return NextResponse.json({ ok: true, id: data.id_auditoria, detalle, resumen });
}
