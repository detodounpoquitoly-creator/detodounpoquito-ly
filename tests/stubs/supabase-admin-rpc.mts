// Sustituto de '@/lib/supabase/admin' que usa el cliente falso fijado por cada caso en globalThis.adminPrueba.
export function supabaseAdmin() {
  return (globalThis as { adminPrueba?: unknown }).adminPrueba;
}
