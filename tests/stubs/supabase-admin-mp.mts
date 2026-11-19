// Sustituto de '@/lib/supabase/admin' para el webhook de MP: estado en globalThis.dbMp.
type Estado = { venta: { id_venta: number; total: number; estado: string } | null; tx: Map<string, unknown>; rpc: unknown[]; rpcResp: { data: unknown; error: { code?: string } | null } };
const db = () => (globalThis as unknown as { dbMp: Estado }).dbMp;

export function supabaseAdmin() {
  return {
    from(tabla: string) {
      return {
        select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: db().venta, error: null }) }) }) }),
        upsert: async (fila: { payment_id: string }) => { if (tabla === "mp_transacciones") db().tx.set(fila.payment_id, fila); return { error: null }; },
      };
    },
    rpc: async (_n: string, args: unknown) => { db().rpc.push(args); return db().rpcResp; },
  };
}
