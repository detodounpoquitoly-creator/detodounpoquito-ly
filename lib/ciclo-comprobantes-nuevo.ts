// Proceso NUEVO en paralelo de comprobantes. No modifica lib/ciclo-comprobantes.ts ni sus tablas.
// Reglas: .txt se salta; .pdf con .csv ya existente se salta; nombres lista/catalog/precios se mueven a "Revisar";
// el resto se lee, se manda a Groq y se guarda con cargar_comprobante_json_nuevo; .csv con error va a la papelera.
import { extractText } from 'unpdf';
import { listarCarpeta, descargarArchivo, type ArchivoDrive } from '@/lib/google-drive';
import { moverArchivo, enviarAPapelera } from '@/lib/google-drive-nuevo';
import { supabaseAdmin } from '@/lib/supabase/admin';

export const CARPETA_COMPROBANTES_NUEVO = 'Comprobantes Recibidos';
export const CARPETA_REVISAR_ID = '1C7x3IuNTldr7tD8fvvZQW66Uibb3PGvA';
const TIPOS_DOCUMENTO = ['factura', 'pago', 'remito', 'no_valido', 'otro', 'recibo'];
const PROVEEDORES_PROHIBIDOS = ['de todo un poquito', 'pino lee ann'];
const MODELO = process.env.GROQ_COMPROBANTES_MODEL || 'openai/gpt-oss-20b';

export type ResultadoNuevo = { nombre: string; estado: string; detalle?: string };
type Json = Record<string, unknown>;

// Mismo prompt que el proceso actual (copiado para no depender de su módulo).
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

const JSON_VACIO = (tipo: string): Json => ({
  tipo_documento: tipo, tipo_comprobante: null, numero: null, fecha: null,
  proveedor: { razon_social: null, cuit: null }, subtotal: null, iva: null, percepciones: null, total: null, items: [],
});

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
  return JSON.parse(String(data?.choices?.[0]?.message?.content ?? '')) as Json;
}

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

async function cargarNuevo(fileId: string, nombre: string, json: Json): Promise<string> {
  const { data, error } = await supabaseAdmin().rpc('cargar_comprobante_json_nuevo', { p_file: fileId, p_nombre: nombre, x: json });
  if (error) throw new Error(error.message);
  return String((data as { estado?: string })?.estado ?? 'desconocido');
}

// Regla de salto: .txt, o .pdf que ya tiene su .csv OCR en la misma carpeta ("X.pdf" y "X.pdfOcr.csv").
export function debeSaltarse(a: ArchivoDrive, todos: ArchivoDrive[]): boolean {
  if (/\.txt$/i.test(a.name) || a.mimeType === 'text/plain') return true;
  if (/\.pdf$/i.test(a.name)) {
    const csv = `${a.name}Ocr.csv`.toLowerCase();
    return todos.some((o) => o.name.toLowerCase() === csv);
  }
  return false;
}

export async function pendientesNuevo(): Promise<{ archivos: ArchivoDrive[]; carpetaId: string; saltados: number }> {
  const { archivos, carpetaId } = await listarCarpeta(CARPETA_COMPROBANTES_NUEVO);
  const aSaltar = archivos.filter((a) => debeSaltarse(a, archivos));
  const restantes = archivos.filter((a) => !aSaltar.includes(a));
  const supa = supabaseAdmin();
  const { data, error } = await supa.from('archivos_procesados_nuevo').select('id_archivo_drive, estado');
  if (error) throw new Error(error.message);
  const estados = new Map((data ?? []).map((r) => [r.id_archivo_drive as string, r.estado as string]));
  const pend = restantes.filter((a) => {
    const e = estados.get(a.id);
    return e === undefined || e === 'revision';
  });
  return { archivos: pend, carpetaId, saltados: aSaltar.length };
}

export async function procesarArchivoNuevo(archivo: ArchivoDrive, carpetaId: string): Promise<ResultadoNuevo> {
  const nombre = archivo.name;
  if (/lista|catalog|precios/i.test(nombre)) {
    await moverArchivo(archivo.id, carpetaId, CARPETA_REVISAR_ID);
    return { nombre, estado: 'movido_a_revisar' };
  }

  if (/\.csv$/i.test(nombre)) {
    const texto = new TextDecoder().decode(await descargarArchivo(archivo.id)).replace(/\s+/g, ' ').trim();
    if (texto.length < 20 || /\berror\b/i.test(texto)) {
      await enviarAPapelera(archivo.id);
      return { nombre, estado: 'papelera', detalle: 'csv con error o sin texto' };
    }
    const json = normalizar(await consultarGroq(texto));
    return { nombre, estado: await cargarNuevo(archivo.id, nombre, json) };
  }

  const texto = archivo.mimeType === 'application/pdf' ? await leerTextoPdf(await descargarArchivo(archivo.id)) : '';
  if (texto.length < 20) {
    return { nombre, estado: await cargarNuevo(archivo.id, nombre, JSON_VACIO('otro')), detalle: 'sin texto legible' };
  }
  const json = normalizar(await consultarGroq(texto));
  return { nombre, estado: await cargarNuevo(archivo.id, nombre, json) };
}
