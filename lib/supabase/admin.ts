import { createClient } from "@supabase/supabase-js";
// Solo para el servidor (webhook). La clave NUNCA lleva NEXT_PUBLIC.
export const supabaseAdmin = () =>
  createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
