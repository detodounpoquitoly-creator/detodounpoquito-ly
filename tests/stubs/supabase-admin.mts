// Sustituto de '@/lib/supabase/admin': los caminos de error probados no deben llegar a la base.
export function supabaseAdmin(): never {
  throw new Error("supabaseAdmin no debe usarse en un camino de error");
}
