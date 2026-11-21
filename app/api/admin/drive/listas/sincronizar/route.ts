import { NextRequest, NextResponse } from "next/server";
import { usuarioActual } from "@/lib/supabase/server";
import { asegurarCarpeta, hijosDeCarpeta, moverArchivo, subirTexto } from "@/lib/google-drive-nuevo";
import { ENCABEZADOS_LISTAS, documentoEncabezado, type EncabezadoLista } from "@/lib/listas-proveedores";

// Sincroniza la carpeta Listas/ de cada proveedor en Drive:
//  - deja un _encabezados.json con las columnas reales y cual es X (costo base);
//  - crea Descartes/ y mueve ahi las listas viejas o duplicadas.
// GET  = plan (no escribe nada). POST = lo aplica. Solo administradores.
// Es idempotente: si ya esta hecho, no repite movimientos ni duplica archivos.

type Accion = { proveedor: string; accion: string; detalle: string; ok?: boolean; error?: string };

async function planificar(e: EncabezadoLista): Promise<{ acciones: Accion[]; descartesId: string | null }> {
  const acciones: Accion[] = [];
  const hijos = await hijosDeCarpeta(e.listasFolderId);
  const descartesId = hijos.find((f) => f.name === "Descartes" && f.mimeType === "application/vnd.google-apps.folder")?.id ?? null;

  if (e.descartes.length > 0 && !descartesId) {
    acciones.push({ proveedor: e.proveedor, accion: "crear-carpeta", detalle: "Descartes" });
  }
  const yaEnDescartes = descartesId ? (await hijosDeCarpeta(descartesId)).map((f) => f.id) : [];
  for (const d of e.descartes) {
    if (yaEnDescartes.includes(d.fileId)) {
      acciones.push({ proveedor: e.proveedor, accion: "omitir", detalle: `${d.nombre} ya esta en Descartes` });
    } else if (!hijos.some((f) => f.id === d.fileId)) {
      acciones.push({ proveedor: e.proveedor, accion: "omitir", detalle: `${d.nombre} no esta en Listas` });
    } else {
      acciones.push({ proveedor: e.proveedor, accion: "mover", detalle: d.nombre });
    }
  }
  const encabezado = hijos.find((f) => f.name === "_encabezados.json");
  acciones.push({
    proveedor: e.proveedor,
    accion: encabezado ? "actualizar" : "subir",
    detalle: `_encabezados.json (X = ${e.columnaX})`,
  });
  return { acciones, descartesId };
}

async function aplicar(e: EncabezadoLista, descartesId: string | null): Promise<Accion[]> {
  const hechas: Accion[] = [];
  let carpetaDescartes = descartesId;
  if (e.descartes.length > 0 && !carpetaDescartes) {
    const c = await asegurarCarpeta("Descartes", e.listasFolderId);
    carpetaDescartes = c.id;
    hechas.push({ proveedor: e.proveedor, accion: "crear-carpeta", detalle: "Descartes", ok: true });
  }
  for (const d of e.descartes) {
    try {
      await moverArchivo(d.fileId, e.listasFolderId, carpetaDescartes as string);
      hechas.push({ proveedor: e.proveedor, accion: "mover", detalle: d.nombre, ok: true });
    } catch (err) {
      hechas.push({ proveedor: e.proveedor, accion: "mover", detalle: d.nombre, ok: false, error: mensaje(err) });
    }
  }
  try {
    const contenido = JSON.stringify(documentoEncabezado(e), null, 2) + "\n";
    const r = await subirTexto("_encabezados.json", contenido, e.listasFolderId);
    hechas.push({
      proveedor: e.proveedor,
      accion: r.actualizado ? "actualizar" : "subir",
      detalle: `_encabezados.json (X = ${e.columnaX})`,
      ok: true,
    });
  } catch (err) {
    hechas.push({ proveedor: e.proveedor, accion: "subir", detalle: "_encabezados.json", ok: false, error: mensaje(err) });
  }
  return hechas;
}

function mensaje(e: unknown) {
  return e instanceof Error ? e.message : String(e);
}

function seleccion(req: NextRequest) {
  const pedidos = new URL(req.url).searchParams.get("proveedores");
  if (!pedidos) return ENCABEZADOS_LISTAS;
  const nombres = pedidos.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  return ENCABEZADOS_LISTAS.filter((e) => nombres.includes(e.proveedor.toLowerCase()));
}

export async function GET(req: NextRequest) {
  const { user, rol } = await usuarioActual();
  if (!user) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  if (rol !== "administrador") return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const acciones: Accion[] = [];
  const errores: Accion[] = [];
  for (const e of seleccion(req)) {
    try {
      const p = await planificar(e);
      acciones.push(...p.acciones);
    } catch (err) {
      errores.push({ proveedor: e.proveedor, accion: "leer", detalle: "Listas", ok: false, error: mensaje(err) });
    }
  }
  return NextResponse.json({
    modo: "plan",
    proveedores: seleccion(req).length,
    acciones,
    errores,
    aviso: "Para aplicarlo: POST a esta misma ruta.",
  });
}

export async function POST(req: NextRequest) {
  const { user, rol } = await usuarioActual();
  if (!user) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  if (rol !== "administrador") return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const hechas: Accion[] = [];
  for (const e of seleccion(req)) {
    try {
      const p = await planificar(e);
      hechas.push(...(await aplicar(e, p.descartesId)));
    } catch (err) {
      hechas.push({ proveedor: e.proveedor, accion: "leer", detalle: "Listas", ok: false, error: mensaje(err) });
    }
  }
  const errores = hechas.filter((h) => h.ok === false);
  return NextResponse.json({
    modo: "aplicado",
    proveedores: seleccion(req).length,
    hechas,
    resumen: { ok: hechas.length - errores.length, errores: errores.length },
  });
}
