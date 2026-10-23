import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const SECRET = Deno.env.get("INGESTA_SECRET") ?? "";
const OPENROUTER_KEY = Deno.env.get("OPENROUTER_API_KEY") ?? "";
const USUARIO = "auto-drive";

const SYSTEM_PROMPT = `Sos un extractor especializado en comprobantes de compra argentinos.
Tu tarea: analizar la imagen y extraer datos estructurados.

REGLAS ESTRICTAS:
- El proveedor es el EMISOR (no "De Todo Un Poquito")
- Devolvé SOLO JSON válido, sin explicaciones
- Números: sin separador de miles, punto decimal
- Fechas: YYYY-MM-DD
- Si falta un campo, usá null
- confianza: 0 a 1 (0=ilegible, 1=perfecto)

ESTRUCTURA JSON (EXACTAMENTE):
{
  "tipo_documento": "factura|pago|remito|no_valido|otro",
  "tipo_comprobante": "FACTURA_A|FACTURA_B|FACTURA_C|NOTA_CREDITO_A|NOTA_CREDITO_B|PRESUPUESTO|REMITO|OTRO",
  "numero": "PPPPP-NNNNNNNN",
  "fecha": "YYYY-MM-DD",
  "proveedor": {
    "razon_social": "",
    "cuit": "solo dígitos"
  },
  "subtotal": 0,
  "iva": 0,
  "percepciones": 0,
  "total": 0,
  "items": [
    {
      "codigo": "",
      "descripcion": "",
      "cantidad": 0,
      "precio_unitario": 0,
      "descuento_pct": 0,
      "importe": 0
    }
  ],
  "confianza": 0.0
}`;

async function extraerConClaude(base64Data: string, mimeType: string): Promise<any> {
  const r = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${OPENROUTER_KEY}`,
      "HTTP-Referer": "https://dtup-web.vercel.app",
      "X-Title": "DTup Comprobantes",
    },
    body: JSON.stringify({
      model: "anthropic/claude-3.5-sonnet-20241022",
      max_tokens: 2000,
      messages: [
        {
          role: "system",
          content: SYSTEM_PROMPT,
        },
        {
          role: "user",
          content: [
            {
              type: "image_url",
              image_url: {
                url: `data:${mimeType};base64,${base64Data}`,
              },
            },
            {
              type: "text",
              text: "Extrae datos del comprobante y devolvé JSON válido.",
            },
          ],
        },
      ],
    }),
  });

  if (!r.ok) {
    const txt = await r.text();
    throw new Error(`OpenRouter API ${r.status}: ${txt.slice(0, 200)}`);
  }

  const d = await r.json();
  const content = d.choices?.[0]?.message?.content ?? "{}";

  // Parse JSON — Claude puede devolver markdown blocks
  const jsonMatch = content.match(/\{[\s\S]*\}/);
  const jsonStr = jsonMatch ? jsonMatch[0] : content;

  return JSON.parse(jsonStr);
}

async function registrarArchivo(a: Record<string, unknown>) {
  const { error } = await db.from("archivos_procesados").upsert(a, { onConflict: "id_archivo_drive" });
  if (error) throw new Error("archivos_procesados: " + error.message);
}

const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json" } });

const normNumero = (n: unknown) => {
  const m = String(n ?? "").match(/(\d{1,5})\D+(\d{1,8})/);
  return m ? `${m[1].padStart(4, "0")}-${m[2].padStart(8, "0")}` : (n ? String(n) : null);
};

const num = (v: unknown) => (v === null || v === undefined || v === "" ? null : Number(v));

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "POST" }, 405);
  if (!SECRET || req.headers.get("x-ingesta-secret") !== SECRET) return json({ error: "no autorizado" }, 401);
  if (!OPENROUTER_KEY) return json({ error: "OPENROUTER_API_KEY no configurada en Supabase secrets" }, 500);

  const { fileId, nombre, mimeType, base64 } = await req.json();
  if (!fileId || !base64) return json({ error: "faltan fileId/base64" }, 400);

  const { data: prev } = await db.from("archivos_procesados").select("estado").eq("id_archivo_drive", fileId).maybeSingle();
  if (prev && prev.estado !== "pendiente") return json({ estado: "ya_registrado", detalle: prev.estado });

  let x: any;
  try {
    x = await extraerConClaude(base64, mimeType || "image/jpeg");
  } catch (e) {
    console.error("Claude Vision error:", e);
    return json({ estado: "error", error: String(e) }, 502);
  }

  const base = {
    id_archivo_drive: fileId,
    nombre: nombre ?? fileId,
    tipo_documento: ["factura", "pago", "remito", "no_valido", "otro"].includes(x.tipo_documento) ? x.tipo_documento : "otro",
    numero_comprobante: normNumero(x.numero),
    fecha_documento: /^\d{4}-\d{2}-\d{2}$/.test(x.fecha ?? "") ? x.fecha : null,
  };

  // Validar fecha: no futuro, no > 1 año atrás
  if (base.fecha_documento) {
    const dias = (Date.now() - Date.parse(base.fecha_documento)) / 864e5;
    if (dias < -2 || dias > 365) x.confianza = 0;
  }

  const cuit = String(x.proveedor?.cuit ?? "").replace(/\D/g, "");
  const confianza = num(x.confianza) ?? 0;

  // Si no es factura o confianza muy baja → revisar
  if (base.tipo_documento !== "factura" || !base.numero_comprobante || !base.fecha_documento ||
      !(x.proveedor?.razon_social || cuit) || confianza < 0.6) {
    await registrarArchivo({ ...base, estado: "revision" });
    return json({ estado: "revision", extraido: x, confianza });
  }

  // Buscar proveedor por CUIT o razón social
  let idProv: number | null = null;

  // 1. Búsqueda exacta por CUIT limpio
  if (cuit) {
    const { data } = await db.from("proveedores").select("id_proveedor, cuit").not("cuit", "is", null);
    idProv = data?.find((p) => String(p.cuit).replace(/\D/g, "") === cuit)?.id_proveedor ?? null;
  }

  // 2. Búsqueda por razón social (case-insensitive, partial match)
  if (!idProv && x.proveedor?.razon_social) {
    const razonLower = x.proveedor.razon_social.toLowerCase().trim();
    const { data } = await db.from("proveedores").select("id_proveedor, razon_social");
    idProv = data?.find((p) => p.razon_social?.toLowerCase().includes(razonLower) || razonLower.includes(p.razon_social?.toLowerCase()))?.[0]?.id_proveedor ?? null;
  }

  // 3. Si aún no hay proveedor, intentar con LIKE en razon_social
  if (!idProv && x.proveedor?.razon_social) {
    const { data } = await db.from("proveedores").select("id_proveedor").ilike("razon_social", `%${x.proveedor.razon_social.split(" ")[0]}%`).limit(1);
    idProv = data?.[0]?.id_proveedor ?? null;
  }

  // Crear proveedor si no existe
  if (!idProv) {
    const { data, error } = await db.from("proveedores").insert({
      razon_social: x.proveedor?.razon_social ?? `CUIT ${cuit}`,
      cuit: cuit ? `${cuit.slice(0, 2)}-${cuit.slice(2, 10)}-${cuit.slice(10)}` : null,
      estado: "ACTIVO",
    }).select("id_proveedor").single();
    if (error) throw new Error("proveedores: " + error.message);
    idProv = data.id_proveedor;
  }

  const tipo = String(x.tipo_comprobante ?? "OTRO").toUpperCase();

  // Chequear duplicado
  const { data: dup } = await db.from("comprobantes_compra").select("id_comprobante")
    .eq("id_proveedor", idProv).eq("tipo_comprobante", tipo).eq("numero_comprobante", base.numero_comprobante).maybeSingle();
  if (dup) {
    await registrarArchivo({ ...base, estado: "revision", id_proveedor: idProv, id_comprobante: dup.id_comprobante });
    return json({ estado: "duplicado", id_comprobante: dup.id_comprobante });
  }

  // Crear comprobante
  const { data: comp, error: eComp } = await db.from("comprobantes_compra").insert({
    id_proveedor: idProv,
    tipo_comprobante: tipo,
    numero_comprobante: base.numero_comprobante,
    fecha_comprobante: base.fecha_documento,
    subtotal: num(x.subtotal),
    total_iva: num(x.iva),
    total_percepciones: num(x.percepciones),
    total_comprobante: num(x.total),
    estado: "CARGADO",
    usuario_responsable: USUARIO,
  }).select("id_comprobante").single();
  if (eComp) throw new Error("comprobantes_compra: " + eComp.message);

  // Mapear items con alias
  const { data: alias } = await db.from("alias_producto_proveedor").select("descripcion_original, id_producto").eq("id_proveedor", idProv);
  const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
  const items = (x.items ?? []).filter((i: any) => i?.descripcion).map((i: any) => {
    const a = alias?.find((al) => norm(al.descripcion_original) === norm(i.descripcion));
    return {
      id_comprobante: comp.id_comprobante,
      id_producto: a?.id_producto ?? null,
      codigo_proveedor: i.codigo || null,
      descripcion_original: i.descripcion,
      cantidad: num(i.cantidad) ?? 0,
      precio_unitario: num(i.precio_unitario) ?? 0,
      descuento_pct: num(i.descuento_pct),
      importe_total: num(i.importe) ?? 0,
      estado_coincidencia: a ? "COINCIDE" : "SIN_COINCIDENCIA",
    };
  });

  if (items.length) {
    const { error } = await db.from("items_compra").insert(items);
    if (error) throw new Error("items_compra: " + error.message);
  }

  // Capturar costos históricos para items con id_producto
  const costosHistoricos = items
    .filter((i: any) => i.id_producto && i.precio_unitario && i.precio_unitario > 0)
    .map((i: any) => ({
      id_producto: i.id_producto,
      id_proveedor: idProv,
      precio_unitario: i.precio_unitario,
      fecha_documento: base.fecha_documento,
      tipo_fuente: "comprobante",
      numero_documento: base.numero_comprobante,
      cantidad_unitaria: i.cantidad,
    }));

  if (costosHistoricos.length) {
    const { error } = await db.from("historial_costos_producto").insert(costosHistoricos).on("CONFLICT", {
      ignoreDuplicates: true,
    });
    if (error) console.warn("historial_costos_producto warning:", error.message);
  }

  // Validar cuadre: suma items vs subtotal (tolerancia 3%)
  const suma = items.reduce((t: number, i: any) => t + (i.importe_total || 0), 0);
  const sub = num(x.subtotal) ?? 0;
  const cuadra = sub > 0 && Math.abs(suma - sub) / sub <= 0.03;
  if (!cuadra) {
    await db.from("comprobantes_compra").update({ estado: "REVISAR" }).eq("id_comprobante", comp.id_comprobante);
  }

  await registrarArchivo({ ...base, estado: "procesado", id_proveedor: idProv, id_comprobante: comp.id_comprobante });
  return json({
    estado: "procesado",
    id_comprobante: comp.id_comprobante,
    id_proveedor: idProv,
    items: items.length,
    costos_registrados: costosHistoricos.length,
    cuadra,
    sin_coincidencia: items.filter((i: any) => !i.id_producto).length,
    modelo: "claude-vision",
  });
});
