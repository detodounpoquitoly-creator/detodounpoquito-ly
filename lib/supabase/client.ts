import { createBrowserClient } from "@supabase/ssr";
import { SUPABASE_KEY } from "@/lib/supabase/key";
export const supabaseBrowser = () =>
  createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, SUPABASE_KEY);
