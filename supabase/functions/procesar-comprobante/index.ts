import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const SECRET = Deno.env.get("INGESTA_SECRET") ?? "";
const GEMINI_KEY = Deno.env.get("GEMINI_API_KEY") ?? "";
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

type ItemExtraido = { codigo?: string | null; descripcion?: string | null; cantidad?: unknown; precio_unitario?: unknown; descuento_pct?: unknown; importe?: unknown };
type ComprobanteExtraido = { subtotal?: unknown; items?: ItemExtraido[] | null; [campo: string]: unknown };

const MODELOS = ["gemini-3.8-flash", "gemini-flash-latest"];

async function extraerConGemini(base64Data: string, mimeType: string): Promise<ComprobanteExtraido> {
  let ultimo = "";
  for (const modelo of MODELOS) {
    const es25 = modelo.includes("2.5") || modelo.includes("latest") || modelo.includes("3.8");
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": GEMINI_KEY },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
        contents: [{
          role: "user",
          parts: [
            { inline_data: { mime_type: mimeType, data: base64Data } },
            { text: "Extrae datos del comprobante y devolvé JSON válido." },
          ],
        }],
        generationConfig: {
          temperature: 0, maxOutputTokens: 4000,
          ...(es25 ? { thinkingConfig: { thinkingBudget: 0 } } : {}),
        },
      }),
    });

    if (r.ok) {
      const d = await r.json();
      const partes = d.candidates?.[0]?.content?.parts ?? [];
      const texto = partes.map((p: { text?: string }) => p.text ?? "").join("");
      const jsonMatch = texto.match(/\{[\s\S]*\}/);
      return JSON.parse(jsonMatch ? jsonMatch[0] : texto || "{}");
    }

    const txt = await r.text();
    ultimo = `Gemini ${modelo} ${r.status}: ${txt.slice(0, 200)}`;
    console.error(ultimo);
    // 404 = modelo retirado (probá el siguiente) · 429/503 = cuota o saturación (el Apps Script reintenta).
    if (![404, 429, 503].includes(r.status)) throw new Error(ultimo);
  }
  throw new Error(ultimo);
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
  if (!GEMINI_KEY) return json({ error: "GEMINI_API_KEY no configurada en Supabase secrets" }, 500);

  const { fileId, nombre, mimeType, base64 } = await req.json();
  if (!fileId || !base64) return json({ error: "faltan fileId/base64" }, 400);

  const { data: prev } = await db.from("archivos_procesados").select("estado").eq("id_archivo_drive", fileId).maybeSingle();
  if (prev && prev.estado !== "pendiente") return json({ estado: "ya_registrado", detalle: prev.estado });

  let x: ComprobanteExtraido;
  try {
    x = await extraerConGemini(base64, mimeType || "image/jpeg");
  } catch (e) {
    console.error("OCR error:", e);
    return json({ estado: "error", error: String(e) }, 502);
  }

  const base = {
    id_archivo_drive: fileId,
    nombre: nombre ?? fileId,
    tipo_documento: ["factura", "pago", "remito", "no_valido", "otro"].includes(x.tipo_documento) ? x.tipo_documento : "otro",
    numero_comprobante: normNumero(x.numero),
    fecha_documento: /^\d{4}-\d{2}-\d{2}$/.test(x.fecha ?? "") ? x.fecha : null,
  };

  if (base.fecha_documento) {
    const dias = (Date.now() - Date.parse(base.fecha_documento)) / 864e5;
    if (dias < -2 || dias > 365) x.confianza = 0;
  }

  const cuit = String(x.proveedor?.cuit ?? "").replace(/\D/g, "");
  const confianza = num(x.confianza) ?? 0;

  if (base.tipo_documento !== "factura" || !base.numero_comprobante || !base.fecha_documento ||
      !(x.proveedor?.razon_social || cuit) || confianza < 0.6) {
    await registrarArchivo({ ...base, estado: "revision", confianza });
    return json({ estado: "revision", extraido: x, confianza });
  }

  let idProv: number | null = null;

  if (cuit) {
    const { data } = await db.from("proveedores").select("id_proveedor, cuit").not("cuit", "is", null);
    idProv = data?.find((p) => String(p.cuit).replace(/\D/g, "") === cuit)?.id_proveedor ?? null;
  }

  if (!idProv && x.proveedor?.razon_social) {
    const { data } = await db.from("proveedores").select("id_proveedor").ilike("razon_social", x.proveedor.razon_social).limit(1);
    idProv = data?.[0]?.id_proveedor ?? null;
  }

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

  const { data: dup } = await db.from("comprobantes_compra").select("id_comprobante")
    .eq("id_proveedor", idProv).eq("tipo_comprobante", tipo).eq("numero_comprobante", base.numero_comprobante).maybeSingle();
  if (dup) {
    await registrarArchivo({ ...base, estado: "revision", id_proveedor: idProv, id_comprobante: dup.id_comprobante, confianza });
    return json({ estado: "duplicado", id_comprobante: dup.id_comprobante });
  }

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
    id_archivo_drive: fileId,
  }).select("id_comprobante").single();
  if (eComp) throw new Error("comprobantes_compra: " + eComp.message);

  const { data: alias } = await db.from("alias_producto_proveedor").select("descripcion_original, id_producto").eq("id_proveedor", idProv);
  const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
  // Limpieza de basura OCR: algunos proveedores (Zamparo) dejan el precio y el dto pegados al final de la
  // descripción (ej: "MR. PET GATO PREMIUM X 10KGS. 32900.00 20% 05%"). Se sacan para que las aliases matcheen.
  const limpiarDescripcion = (d: string) => {
    let t = String(d);
    let m: RegExpMatchArray | null;
    while ((m = t.match(/(\s+\d[\d.,]*%?)+\s*$/)) !== null) {
      // Un número corto y suelto al final puede ser legítimo (ej: talle 40): solo se corta si hay %, decimales o 3+ dígitos.
      if (!/%|\.\d|\d{3,}/.test(m[0])) break;
      t = t.slice(0, m.index).trimEnd();
    }
    return t.trim();
  };
  // Matcheo por EAN: prioridad 1 (el EAN es único). Después alias de proveedor.
  const { data: eans } = await db.from("productos").select("id_producto, codigo_ean").not("codigo_ean", "is", null);
  const porEan = new Map((eans ?? []).map((p: { codigo_ean: string; id_producto: number }) => [String(p.codigo_ean).trim(), p.id_producto]));
  const items = (x.items ?? []).filter((i) => i?.descripcion).map((i) => {
    const desc = limpiarDescripcion(String(i.descripcion));
    const idEan = i.codigo ? porEan.get(String(i.codigo).trim()) : undefined;
    const a = alias?.find((al) => norm(al.descripcion_original) === norm(desc));
    const idProd = idEan ?? a?.id_producto ?? null;
    return {
      id_comprobante: comp.id_comprobante,
      id_producto: idProd,
      codigo_proveedor: i.codigo || null,
      descripcion_original: desc,
      cantidad: num(i.cantidad) ?? 0,
      precio_unitario: num(i.precio_unitario) ?? 0,
      descuento_pct: num(i.descuento_pct),
      importe_total: num(i.importe) ?? 0,
      estado_coincidencia: idProd ? "COINCIDE" : "SIN_COINCIDENCIA",
    };
  });

  if (items.length) {
    const { error } = await db.from("items_compra").insert(items);
    if (error) {
      // Igual que lib/scripts/procesar-comprobante.ts: no dejar un comprobante sin ítems. Se borra y el archivo queda pendiente para reintentar.
      await db.from("comprobantes_compra").delete().eq("id_comprobante", comp.id_comprobante);
      throw new Error("items_compra (se deshizo el comprobante): " + error.message);
    }
  }

  const suma = items.reduce((t: number, i) => t + (i.importe_total || 0), 0);
  const sub = num(x.subtotal) ?? 0;
  const cuadra = sub > 0 && Math.abs(suma - sub) / sub <= 0.03;
  if (!cuadra) {
    await db.from("comprobantes_compra").update({ estado: "REVISAR" }).eq("id_comprobante", comp.id_comprobante);
  }

  // "procesado" = pasó los filtros y está listo para aprobar. Sin cuadre o con ítems sin producto, queda en revisión.
  const listo = cuadra && items.every((i) => i.id_producto);
  await registrarArchivo({ ...base, estado: listo ? "procesado" : "revision", id_proveedor: idProv, id_comprobante: comp.id_comprobante, confianza });
  return json({
    estado: "procesado",
    id_comprobante: comp.id_comprobante,
    id_proveedor: idProv,
    items: items.length,
    cuadra,
    sin_coincidencia: items.filter((i) => !i.id_producto).length,
    modelo: MODELOS[0],
  });
});
