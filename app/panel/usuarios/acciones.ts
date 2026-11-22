"use server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { usuarioActual } from "@/lib/supabase/server";
import { SECCIONES, CAMPOS_PRODUCTO } from "@/lib/secciones";

const VALIDAS: string[] = [...SECCIONES.map((s) => s.k), ...CAMPOS_PRODUCTO.map((c) => c.k)];

// Da de alta a un vendedor: crea la cuenta si no existe, o promueve a una cuenta ya registrada.
// Solo lo puede hacer un administrador (se vuelve a comprobar acá, en el servidor).
export async function altaVendedor(f: { nombre: string; email: string; password: string; permisos: string[]; administrador?: boolean }): Promise<{ ok: boolean; msg: string }> {
  const { rol } = await usuarioActual();
  if (rol !== "administrador") return { ok: false, msg: "No autorizado." };

  const email = f.email.trim().toLowerCase();
  const nombre = f.nombre.trim();
  const permisos = f.permisos.filter((p) => VALIDAS.includes(p) && (!p.startsWith("productos.") || f.permisos.includes("productos")));
  if (!nombre || !/^\S+@\S+\.\S+$/.test(email)) return { ok: false, msg: "Completá el nombre y un correo válido." };

  const adm = supabaseAdmin();
  const { data: ex } = await adm.from("perfiles").select("id,rol").eq("email", email).maybeSingle();
  let id = ex?.id as string | undefined;

  if (ex) {
    if (ex.rol === "administrador") return { ok: false, msg: "Ese correo ya es administrador." };
  } else {
    if (f.password.length < 6) return { ok: false, msg: "La contraseña inicial debe tener al menos 6 caracteres." };
    const { data, error } = await adm.auth.admin.createUser({ email, password: f.password, email_confirm: true, user_metadata: { nombre } });
    if (error || !data.user) return { ok: false, msg: error?.message ?? "No se pudo crear el usuario." };
    id = data.user.id;
  }

  // Administrador: solo lo concede otro administrador (ya comprobado arriba).
  const esAdmin = f.administrador === true;
  const { error } = await adm.from("perfiles").update({ rol: esAdmin ? "administrador" : "vendedor", permisos: esAdmin ? [] : permisos, ...(ex ? {} : { nombre }) }).eq("id", id!);
  if (error) return { ok: false, msg: error.message };
  await adm.from("auditoria").insert({ modulo: "Panel", accion: esAdmin ? "ALTA_ADMINISTRADOR" : "ALTA_VENDEDOR", descripcion: `${email} (${esAdmin ? "administrador" : "vendedor"})`, usuario_responsable: "admin" });
  const rolTxt = esAdmin ? "Administrador" : "Vendedor";
  return { ok: true, msg: ex ? `Esa cuenta ya existía: ahora es ${rolTxt.toLowerCase()}.` : `${rolTxt} creado. Pasale el correo y la contraseña inicial.` };
}
