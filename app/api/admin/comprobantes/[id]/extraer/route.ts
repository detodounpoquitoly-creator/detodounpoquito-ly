import { NextRequest, NextResponse } from "next/server";
import { usuarioActual } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { claveTipo } from "@/lib/tipos-comprobante";

// Paso 1 de la carga: lee el documento del borrador con un modelo que ve imágenes, decide si es un
// comprobante o una lista y completa proveedor, fecha, tipo, número, importes y renglones.
// Los efectos (cuenta, stock, costo) se preseleccionan desde regla_impacto_proveedor.
export const maxDuration = 60;

const MODELO = process.env.ANTHROPIC_COMPROBANTES_MODEL || "claude-sonnet-5-5";
const MEDIA: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", pdf: "application/pdf" };
const TIPOS_OK = [
  "FACTURA_A", "FACTURA_B", "FACTURA_C", "FACTURA_M", "FACTURA_X", "NOTA_CREDITO_A", "NOTA_CREDITO_B", "NOTA_CREDITO_C", "NOTA_CREDITO_X",
  "NOTA_DEBITO_A", "NOTA_DEBITO_B", "NOTA_DEBITO_C", "NOTA_DEBITO_X", "REMITO", "COMPROBANTE_X", "TRANSFERENCIA", "PAGO",
];

const PROMPT = `Sos el lector de documentos de compra de DTup (pet shop argentino). Recibís la imagen o el PDF de UN documento y devolvés SOLO un objeto JSON:
{"tipo_documento":"comprobante|lista|pago|no_valido","tipo_comprobante":"FACTURA_A|FACTURA_B|FACTURA_C|FACTURA_X|NOTA_CREDITO_A|NOTA_CREDITO_B|NOTA_CREDITO_X|NOTA_DEBITO_A|REMITO|PRESUPUESTO_X|TRANSFERENCIA|PAGO|OTRO|null","numero":"PPPP-NNNNNNNN o null","fecha":"YYYY-MM-DD o null","proveedor":{"razon_social":"string o null","cuit":"11 dígitos sin guiones o null"},"subtotal":number,"iva":number,"percepciones":number,"retencion":number,"total":number,"items":[{"codigo":"string o null","descripcion":"string","cantidad":number,"precio_unitario":number,"descuento_pct":number,"descuento_02_pct":number,"descuento_03_pct":number,"importe":number}],"calidad":"buena|dudosa|ilegible","observaciones":"string o null"}
Reglas:
- tipo_documento "lista" si es una lista de precios o catálogo (muchos productos con precio, sin número de comprobante ni total a pagar).
- El proveedor es SIEMPRE el EMISOR del documento, nunca el receptor ni "De Todo Un Poquito" ni "Pino Lee Ann".
- Presupuesto, remito o nota de venta con una X grande: tipo_comprobante "PRESUPUESTO_X" (se unifican como Comprobante X).
- Los importes en pesos van como número (1.234,50 -> 1234.5). Si no hay IVA discriminado, iva 0.
- Descuentos: "descuento_pct" es el primer descuento del renglón y "descuento_02_pct" el segundo (los dos fijos, ambos sobre el precio de lista). "descuento_03_pct" es un descuento ocasional o promo que aparece aparte; si no está, 0. No inventes descuentos y no los sumes en un solo número.
- "retencion": importe retenido en la cabecera (no suma al total); 0 si no hay.
- Transferencias y recibos de pago: tipo_documento "pago", items [], y numero = el número de operación o de comprobante de la transferencia (por ejemplo "N.º de operación de Mercado Pago" o "No Comprobante" del banco), solo dígitos.
- Ignorá anotaciones manuscritas para los importes, salvo que sean el único dato; si dudás, calidad "dudosa" y explicalo en observaciones.
- No inventes datos: si falta un campo usá null o 0.`;

type Linea = { codigo?: string | null; descripcion?: string; cantidad?: number; precio_unitario?: number; descuento_pct?: number; descuento_02_pct?: number; descuento_03_pct?: number; importe?: number };
type Lectura = {
  tipo_documento?: string; tipo_comprobante?: string | null; numero?: string | null; fecha?: string | null;
  proveedor?: { razon_social?: string | null; cuit?: string | null }; subtotal?: number; iva?: number; percepciones?: number; retencion?: number; total?: number;
  items?: Linea[]; calidad?: string; observaciones?: string | null;
};

const n = (v: unknown) => { const x = Number(v); return Number.isFinite(x) ? x : 0; };
const r2 = (v: number) => Math.round(v * 100) / 100;
const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim();

function tipoInterno(t: string | null | undefined): string | null {
  if (!t) return null;
  const c = claveTipo(t);
  if (/^(PRESUPUESTO|NOTA_DE_VENTA|REMITO_X|COMPROBANTE_X)/.test(c)) return "COMPROBANTE_X";
  return TIPOS_OK.includes(c) ? c : null;
}

export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { user, rol, sb } = await usuarioActual();
  if (!user) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  if (rol !== "administrador") return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return NextResponse.json({ error: "Falta ANTHROPIC_API_KEY en el servidor: el borrador queda vacío para completar a mano." }, { status: 503 });

  const { id } = await params;
  const idComp = parseInt(id);
  if (!idComp) return NextResponse.json({ error: "Comprobante inválido" }, { status: 400 });

  const { data: comp } = await sb.from("comprobantes_compra").select("*").eq("id_comprobante", idComp).maybeSingle();
  if (!comp) return NextResponse.json({ error: "Comprobante no encontrado" }, { status: 404 });
  if (comp.estado !== "BORRADOR") return NextResponse.json({ error: "Solo se lee un borrador" }, { status: 409 });
  if (!comp.imagen_path) return NextResponse.json({ error: "El borrador no tiene archivo" }, { status: 422 });

  // 1) Descargar el documento y leerlo.
  const dl = await supabaseAdmin().storage.from("comprobantes").download(comp.imagen_path);
  if (dl.error || !dl.data) return NextResponse.json({ error: dl.error?.message ?? "No se pudo leer el archivo" }, { status: 500 });
  const ext = String(comp.imagen_path).split(".").pop()?.toLowerCase() ?? "";
  const media = MEDIA[ext];
  if (!media) return NextResponse.json({ error: "Formato no admitido" }, { status: 415 });
  const b64 = Buffer.from(await dl.data.arrayBuffer()).toString("base64");
  const bloque = media === "application/pdf"
    ? { type: "document", source: { type: "base64", media_type: media, data: b64 } }
    : { type: "image", source: { type: "base64", media_type: media, data: b64 } };

  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": apiKey, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model: MODELO, max_tokens: 4000, system: PROMPT, messages: [{ role: "user", content: [bloque, { type: "text", text: "Leé el documento y devolvé el JSON." }] }] }),
  });
  if (!res.ok) return NextResponse.json({ error: `El lector respondió ${res.status}` }, { status: 502 });
  const cuerpo = await res.json() as { content?: { type: string; text?: string }[] };
  const texto = (cuerpo.content ?? []).filter((c) => c.type === "text").map((c) => c.text).join("");
  let lec: Lectura;
  try { lec = JSON.parse(texto.slice(texto.indexOf("{"), texto.lastIndexOf("}") + 1)); } catch { return NextResponse.json({ error: "No se pudo interpretar la lectura del documento" }, { status: 422 }); }

  // 2) Lista de precios: tiene su propio proceso, acá no se escribe nada.
  if (lec.tipo_documento === "lista") return NextResponse.json({ ok: true, documento: "lista", calidad: lec.calidad ?? null });
  if (lec.tipo_documento === "no_valido") return NextResponse.json({ ok: false, documento: "no_valido", rechazar: true, motivo: lec.observaciones ?? "Documento no legible" });

  // 3) Datos requeridos.
  const tipo = tipoInterno(lec.tipo_comprobante) ?? (lec.tipo_documento === "pago" ? "TRANSFERENCIA" : null);
  const fecha = lec.fecha && /^\d{4}-\d{2}-\d{2}$/.test(lec.fecha) ? lec.fecha : null;
  // En una transferencia el número es el de operación; si no se lee, falta el requerido (no se inventa un ID del sistema).
  const numero = lec.numero?.trim() || null;
  const total = r2(n(lec.total));
  const iva = r2(n(lec.iva)), perc = r2(n(lec.percepciones)), ret = r2(n(lec.retencion));
  const subtotal = r2(lec.subtotal != null ? n(lec.subtotal) : total - iva - perc);
  const faltan = [!tipo && "tipo", !numero && "número", !fecha && "fecha", !(total > 0) && "total"].filter(Boolean) as string[];

  const { data: prov } = await sb.from("proveedores").select("razon_social,cuit").eq("id_proveedor", comp.id_proveedor).maybeSingle();
  const cuitDoc = (lec.proveedor?.cuit ?? "").replace(/\D/g, "");
  const cuitProv = (prov?.cuit ?? "").replace(/\D/g, "");
  const avisos: string[] = [];
  if (cuitDoc && cuitProv && cuitDoc !== cuitProv) avisos.push(`El CUIT del documento (${cuitDoc}) no coincide con el del proveedor elegido (${cuitProv}).`);
  if (lec.calidad && lec.calidad !== "buena") avisos.push(`Calidad ${lec.calidad}: revisá los datos${lec.observaciones ? ` (${lec.observaciones})` : ""}.`);

  // 4) Efectos desde la regla del proveedor para ese tipo.
  let efectos: { cta: boolean; stock: boolean; costo: boolean } | null = null;
  if (tipo) {
    const { data: regla } = await sb.from("regla_impacto_proveedor").select("accion_cta_cte,accion_stock,accion_costo")
      .eq("id_proveedor", comp.id_proveedor).eq("tipo_comprobante", tipo).maybeSingle();
    if (regla && regla.accion_cta_cte != null) {
      efectos = { cta: regla.accion_cta_cte !== "sin_accion", stock: regla.accion_stock !== "sin_accion", costo: regla.accion_costo !== "sin_accion" };
    } else avisos.push("No hay regla de efectos para este proveedor y tipo: elegilos a mano.");
  }

  // 5) Guardar la cabecera (solo lo que se pudo leer).
  const cab: Record<string, unknown> = { subtotal, total_iva: iva, total_percepciones: perc, total_comprobante: total };
  if (ret > 0) cab.retenciones = ret;
  if (tipo) cab.tipo_comprobante = tipo;
  if (numero) cab.numero_comprobante = numero;
  if (fecha) cab.fecha_comprobante = fecha;
  if (efectos) Object.assign(cab, { imputa_cta_cte: efectos.cta, imputa_stock: efectos.stock, imputa_costo: efectos.costo });
  const up = await sb.from("comprobantes_compra").update(cab).eq("id_comprobante", idComp);
  if (up.error) {
    // Factura repetida: lo bloquea el trigger (23505 o el control por número) aunque ya esté aprobada.
    const dup = up.error.code === "23505" || /ya está cargada/i.test(up.error.message);
    if (!dup) return NextResponse.json({ error: up.error.message }, { status: 500 });
    // Se busca el comprobante existente (mismo proveedor y mismo número, comparando solo los dígitos)
    // para poder abrirlo en vez de dejar un borrador vacío que nunca se podrá guardar.
    const digitos = (s: unknown) => String(s ?? "").replace(/\D/g, "").replace(/^0+/, "");
    const numLeido = digitos(numero);
    const { data: candidatos } = await sb.from("comprobantes_compra")
      .select("id_comprobante,numero_comprobante,estado")
      .eq("id_proveedor", comp.id_proveedor).neq("id_comprobante", idComp);
    const existente = numLeido
      ? (candidatos ?? []).find((c) => digitos(c.numero_comprobante) === numLeido) ?? null
      : null;
    return NextResponse.json({
      error: up.error.message, duplicado: true,
      id_existente: existente?.id_comprobante ?? null, estado_existente: existente?.estado ?? null,
      numero: existente?.numero_comprobante ?? numero,
    }, { status: 409 });
  }

  // 6) Renglones, vinculados con el mapeo del proveedor.
  const lineas = (lec.items ?? []).filter((l) => l.descripcion && n(l.cantidad) > 0);
  let vinculados = 0;
  if (lineas.length) {
    const { data: alias } = await sb.from("alias_producto_proveedor").select("descripcion_original,id_producto").eq("id_proveedor", comp.id_proveedor);
    const mapa = new Map((alias ?? []).map((a) => [norm(String(a.descripcion_original)), Number(a.id_producto)]));
    const filas = lineas.map((l) => {
      const idProd = mapa.get(norm(String(l.descripcion))) ?? null;
      if (idProd) vinculados++;
      const cantidad = n(l.cantidad), precio = n(l.precio_unitario), dto = Math.min(99.99, Math.max(0, n(l.descuento_pct)));
      const dto2 = Math.min(99.99, Math.max(0, n(l.descuento_02_pct)));
      const dto3 = Math.min(99.99, Math.max(0, n(l.descuento_03_pct)));
      return {
        id_comprobante: idComp, id_producto: idProd, codigo_proveedor: l.codigo ?? null, descripcion_original: String(l.descripcion).slice(0, 250),
        cantidad, precio_unitario: precio, descuento_pct: dto, descuento_02_pct: dto2, descuento_03_pct: dto3,
        importe_total: r2(n(l.importe) || cantidad * precio * (1 - dto / 100)),
        estado_coincidencia: idProd ? "COINCIDE" : "PENDIENTE", iva_pct: iva > 0 && subtotal > 0 ? Math.round((iva / subtotal) * 100) : 0,
      };
    });
    await sb.from("items_compra").delete().eq("id_comprobante", idComp);
    let ins = await sb.from("items_compra").insert(filas);
    // Si la base todavía no tiene Dto2/Dto3 (migración 20261207 sin correr), se cargan las filas sin esas columnas.
    if (ins.error && (ins.error.code === "42703" || ins.error.code === "PGRST204")) {
      const sinDtos = filas.map((f) => {
        const c: Record<string, unknown> = { ...f };
        delete c.descuento_02_pct;
        delete c.descuento_03_pct;
        return c;
      });
      ins = await sb.from("items_compra").insert(sinDtos);
    }
    if (ins.error) avisos.push(`No se guardaron los renglones: ${ins.error.message}`);
  }

  await sb.from("auditoria").insert({
    modulo: "COMPRAS", accion: "LEER_DOCUMENTO", usuario_responsable: "lector",
    descripcion: `Comprobante ${idComp}: ${tipo ?? "sin tipo"} ${numero ?? "sin número"}, ${lineas.length} renglones (${vinculados} vinculados)`,
  });

  return NextResponse.json({
    ok: faltan.length === 0, documento: "comprobante", faltan, avisos, rechazar: faltan.length > 0 && lec.calidad === "ilegible",
    tipo, numero, fecha, total, renglones: lineas.length, vinculados, efectos,
  });
}
