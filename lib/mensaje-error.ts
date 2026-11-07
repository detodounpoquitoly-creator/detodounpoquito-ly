// Texto legible de un error atrapado. Los errores de Supabase/PostgREST son objetos planos con `message`, no instancias de Error.
export function mensajeError(e: unknown): string {
  if (e instanceof Error) return e.message;
  if (e && typeof e === "object" && "message" in e) return String((e as { message: unknown }).message);
  return String(e);
}
