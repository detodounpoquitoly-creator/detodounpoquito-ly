// Asistente de escritorio: memoria de comandos y registro de uso.
// Fase 1: la voz solo transcribe, compara contra comandos aprobados y registra. No ejecuta acciones de stock.

export type EstadoComando = "pendiente" | "aprobado" | "rechazado";

export type ComandoAsistente = {
  id: number;
  frase: string;
  frase_norm: string;
  accion: string | null;
  estado: EstadoComando;
  created_at: string;
};

// Normaliza una frase para comparar: minúsculas, sin tildes, sin signos, espacios simples.
export function normalizarFrase(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9ñ\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// Las tablas nuevas todavía no están en los tipos generados de Supabase: acceso tipado a mano.
type ConsultaSimple = {
  select: (cols: string) => ConsultaSimple;
  eq: (col: string, val: unknown) => ConsultaSimple;
  order: (col: string, opts?: { ascending?: boolean }) => ConsultaSimple;
  limit: (n: number) => ConsultaSimple;
  maybeSingle: () => Promise<{ data: unknown; error: { message: string } | null }>;
  insert: (fila: unknown) => Promise<{ error: { message: string } | null }>;
  update: (patch: unknown) => ConsultaSimple;
  upsert: (fila: unknown, opts: { onConflict: string; ignoreDuplicates: boolean }) => Promise<{ error: { message: string } | null }>;
  then: Promise<{ data: unknown; error: { message: string } | null }>["then"];
};

export function tablaAsistente(sb: unknown, nombre: string): ConsultaSimple {
  return (sb as { from: (t: string) => ConsultaSimple }).from(nombre);
}
