// Sustituto de '@/lib/supabase/server' para las pruebas de rutas. La sesión se fija por caso en globalThis.sesionPrueba.
export async function usuarioActual() {
  return (globalThis as { sesionPrueba?: unknown }).sesionPrueba ?? { user: null, rol: null, sb: null, nombre: null };
}
