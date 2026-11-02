import { supabaseServer } from "@/lib/supabase/server";
import { redirect } from "next/navigation";

export const metadata = {
  title: "Drive",
  description: "Archivos de comprobantes recibidos y listas de precios, con pendientes de mapeo y aprobación",
};

export default async function DrivePage() {
  const sb = await supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) redirect("/login");

  const configurado = Boolean(process.env.GOOGLE_SERVICE_ACCOUNT_JSON && process.env.DRIVE_ROOT_FOLDER_ID);

  return (
    <div className="space-y-4 p-4">
      <h1 className="text-2xl font-semibold">Drive</h1>
      <section className="rounded-lg border border-line bg-panel p-4">
        <p className="text-sm font-semibold text-muted">Explorador de archivos</p>
        {configurado ? (
          <p className="mt-2 text-sm">Conectado. El listado de archivos se implementa en el paso siguiente.</p>
        ) : (
          <p className="mt-2 text-sm text-muted">
            Falta configurar la Service Account de Google Drive (variables <code>GOOGLE_SERVICE_ACCOUNT_JSON</code> y <code>DRIVE_ROOT_FOLDER_ID</code>).
          </p>
        )}
      </section>
      <section className="rounded-lg border border-line bg-panel p-4">
        <p className="text-sm font-semibold text-muted">Pendientes y aprobaciones</p>
        <p className="mt-2 text-sm text-muted">Ítems y comprobantes sin mapear aparecerán aquí.</p>
      </section>
    </div>
  );
}
