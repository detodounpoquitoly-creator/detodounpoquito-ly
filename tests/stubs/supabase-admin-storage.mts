// Sustituto de '@/lib/supabase/admin' para probar /extraer: el archivo del borrador se fija por
// caso en globalThis.archivoPrueba (Blob/File) y download() lo devuelve tal cual.
export function supabaseAdmin() {
  return {
    storage: {
      from: () => ({
        download: async () => {
          const data = (globalThis as { archivoPrueba?: unknown }).archivoPrueba;
          return data
            ? { data, error: null }
            : { data: null, error: { message: "sin archivo de prueba" } };
        },
      }),
    },
  };
}
