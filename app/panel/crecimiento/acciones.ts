"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { usuarioActual } from "@/lib/supabase/server";

const volver = (msg: string, ok: boolean) =>
  redirect(`/panel/crecimiento?${ok ? "ok" : "error"}=${encodeURIComponent(msg)}`);

export async function guardarConfigCrecimiento(form: FormData) {
  const { sb, rol } = await usuarioActual();
  if (rol !== "administrador") volver("Solo el administrador puede cambiar esto.", false);
  const pct = Number(String(form.get("referido_pct") ?? "").replace(",", "."));
  const dias = Number(form.get("reposicion_dias_aviso"));
  if (!(pct >= 0 && pct <= 50)) volver("El descuento tiene que estar entre 0 y 50%.", false);
  if (!(Number.isInteger(dias) && dias >= 1 && dias <= 14)) volver("Los días de aviso tienen que estar entre 1 y 14.", false);
  const ahora = new Date().toISOString();
  const { error } = await sb.from("configuracion").upsert([
    { clave: "referido_pct", valor: String(pct), actualizado_en: ahora },
    { clave: "reposicion_dias_aviso", valor: String(dias), actualizado_en: ahora },
  ]);
  if (error) volver(error.message, false);
  revalidatePath("/panel/crecimiento");
  volver("Guardado.", true);
}
