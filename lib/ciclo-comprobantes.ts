import { extractText } from 'unpdf';
import { listarCarpeta, descargarArchivo, type ArchivoDrive } from '@/lib/google-drive';
import { supabaseAdmin } from '@/lib/supabase/admin';

// Ciclo de comprobantes: carpeta Drive -> texto del PDF -> Groq (JSON) -> cargar_comprobante_json.
// Sin OCR: los PDF con capa de texto se leen directo. Los escaneados sin texto quedan como "otro".

export const CARPETA_COMPROBANTES = 'Comprobantes Recibidos';
const SUBCARPETAS_IGNORADAS = ['procesados', 'revisar', 'revision', 'listas'];
const TIPOS_DOCUMENTO = ['factura', 'pago', 'remito', 'no_valido', 'otro', 'recibo'];
const PROVEEDORES_PROHIBIDOS = ['de todo un poquito', 'pino lee ann'];
const MODELO = process.env.GROQ_COMPROBANTES_MODEL || 'openai/gpt-oss-20b';

export type ResultadoArchivo = { nombre: string; estado: string; detalle?: string };

type Json = Record<string, unknown>;

const PROMPT_SISTEMA = `Sos el cargador de comprobantes de compra de DTup (pet shop argentino).
Recibís el texto de un comprobante y devolvés SOLO un objeto JSON con esta forma:
{"tipo_documento":"factura|pago|remito|no_valido|otro","tipo_comprobante":"FACTURA_A|FACTURA_B|FACTURA_C|NOTA_CREDITO_A|NOTA_CREDITO_B|PAGO|TRANSFERENCIA|OTRO|null","numero":"PPPP-NNNNNNNN o null","fecha":"YYYY-MM-DD o null","proveedor":{"razon_social":"string","cuit":"11 dígitos sin guiones"},"subtotal":number,"iva":number,"percepciones":number,"total":number,"items":[{"codigo":"string o null","descripcion":"string","cantidad":number,"precio_unitario":number,"descuento_pct":number,"importe":number}]}
Reglas:
- proveedor es SIEMPRE el EMISOR del comprobante (quien lo emite), nunca el receptor. Nunca "De Todo Un Poquito" ni "Pino Lee Ann".
- Números en pesos con punto de miles y coma decimal convertidos a number (1.234,50 -> 1234.5).
- Bonificaciones o descuentos financieros van como un ítem aparte con "(bonif)" en la descripción.
- Recibos de pago y transferencias: tipo_documento "pago", items [].
- Si no es un comprobante legible, tipo_documento "no_valido".
- No inventes datos: si falta un campo, usá null o 0.`;

// Clasificación por nombre y tipo: se decide antes de leer el archivo.
export function clasificarNombre(nombre: string): 'lista' | 'texto' | 'comprobante' {
  if (/\.txt$/i.test(nombre)) return 'texto';
  if (/lista|catalog|precios/i.test(nombre)) return 'lista';
  return 'comprobante';
}

async function leerTextoPdf(bytes: ArrayBuffer): Promise<string> {
  const { text } = await extractText(new Uint8Array(bytes), { mergePages: true });
  return String(text ?? '').replace(/\s+/g, ' ').trim();
}

async function consultarGroq(texto: string): Promise<Json> {
  const clave = process.env.GROQ_API_KEY;
  if (!clave) throw new Error('Falta GROQ_API_KEY en el servidor.');
  const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { authorization: `Bearer ${clave}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      model: MODELO,
      temperature: 0,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: PROMPT_SISTEMA },
        { role: 'user', content: `Texto del comprobante:\n${texto.slice(0, 12000)}` },
      ],
    }),
  });
  if (!res.ok) throw new Error(`Groq respondió ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const data = await res.json();
  const contenido = String(data?.choices?.[0]?.message?.content ?? '');
  const json = JSON.parse(contenido) as Json;
  return json;
}

// Normaliza lo que devolvió la IA antes de mandarlo a la base.
function normalizar(j: Json): Json {
  const proveedor = (j.proveedor ?? {}) as { razon_social?: string | null; cuit?: string | null };
  const razon = String(proveedor.razon_social ?? '').trim();
  const prohibido = PROVEEDORES_PROHIBIDOS.some((p) => razon.toLowerCase().includes(p));
  const tipo = TIPOS_DOCUMENTO.includes(String(j.tipo_documento)) ? String(j.tipo_documento) : 'otro';
  return {
    ...j,
    tipo_documento: tipo,
    proveedor: {
      razon_social: prohibido ? null : razon || null,
      cuit: String(proveedor.cuit ?? '').replace(/\D/g, '') || null,
    },
    items: Array.isArray(j.items) ? j.items : [],
  };
}

const JSON_VACIO = (tipo: string): Json => ({
  tipo_documento: tipo, tipo_comprobante: null, numero: null, fecha: null,
  proveedor: { razon_social: null, cuit: null }, subtotal: null, iva: null, percepciones: null, total: null, items: [],
});

async function cargar(fileId: string, nombre: string, json: Json): Promise<string> {
  const { data, error } = await supabaseAdmin().rpc('cargar_comprobante_json', { p_file: fileId, p_nombre: nombre, x: json });
  if (error) throw new Error(error.message);
  return String((data as { estado?: string })?.estado ?? 'desconocido');
}

// Procesa un archivo pendiente. Devuelve el estado que dejó la base.
export async function procesarArchivo(archivo: ArchivoDrive): Promise<ResultadoArchivo> {
  const nombre = archivo.name;
  const tipoArchivo = clasificarNombre(nombre);
  if (tipoArchivo === 'texto' || archivo.mimeType === 'text/plain') return { nombre, estado: 'saltado' };
  if (tipoArchivo === 'lista') {
    return { nombre, estado: await cargar(archivo.id, nombre, JSON_VACIO('no_valido')) };
  }

  const texto = archivo.mimeType === 'application/pdf'
    ? await leerTextoPdf(await descargarArchivo(archivo.id))
    : '';
  if (texto.length < 20) {
    return { nombre, estado: await cargar(archivo.id, nombre, JSON_VACIO('otro')), detalle: 'sin texto legible' };
  }

  const json = normalizar(await consultarGroq(texto));
  return { nombre, estado: await cargar(archivo.id, nombre, json) };
}

// Archivos de la carpeta que todavía no están procesados (o quedaron en revisión).
export async function pendientes(): Promise<{ archivos: ArchivoDrive[]; totalCarpeta: number }> {
  const { archivos } = await listarCarpeta(CARPETA_COMPROBANTES);
  const visibles = archivos.filter((a) => !SUBCARPETAS_IGNORADAS.includes(a.name.toLowerCase()));
  const { data, error } = await supabaseAdmin().from('archivos_procesados').select('id_archivo_drive, estado');
  if (error) throw new Error(error.message);
  const estados = new Map((data ?? []).map((r) => [r.id_archivo_drive as string, r.estado as string]));
  const pend = visibles.filter((a) => {
    const e = estados.get(a.id);
    return e === undefined || e === 'revision';
  });
  return { archivos: pend, totalCarpeta: visibles.length };
}
