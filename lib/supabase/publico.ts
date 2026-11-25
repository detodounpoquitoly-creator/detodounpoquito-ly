import { createClient } from "@supabase/supabase-js";
import { SUPABASE_KEY } from "./key";

// Cliente anónimo, sin la sesión del usuario, para leer el catálogo de la tienda.
// catalogo_web respeta los permisos de quien consulta (security_invoker) y los precios solo se pueden leer
// como visitante, administrador o con permiso de costos: con la sesión de un cliente la tienda quedaba vacía.
// No dar lectura de `precios` a los usuarios con sesión: esa tabla tiene los costos.
export const supabaseCatalogo = () =>
  createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, SUPABASE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
