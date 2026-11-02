import { redirect } from "next/navigation";
import { usuarioActual } from "@/lib/supabase/server";
import Entrenamiento from "./entrenamiento";

// Memoria del asistente: solo el administrador aprueba comandos.
export const dynamic = "force-dynamic";

export default async function PaginaEntrenamiento() {
  const { rol } = await usuarioActual();
  if (rol !== "administrador") redirect("/panel/asistente");
  return <Entrenamiento />;
}
