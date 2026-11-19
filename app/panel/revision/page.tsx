import { redirect } from "next/navigation";
import { usuarioActual } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

// Ly: esta pantalla de revisión (pendientes del OCR) no sirve: la revisión del comprobante
// es la de /panel/ingreso/revision (imagen al lado, renglones, efectos y aprobación).
export default async function RevisionPage() {
  const { user } = await usuarioActual();
  if (!user) redirect("/login");
  redirect("/panel/ingreso/revision");
}
