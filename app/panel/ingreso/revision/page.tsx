import { redirect } from 'next/navigation';
import RevisionComprobantes from '@/components/admin/RevisionComprobantes';
import { usuarioActual } from '@/lib/supabase/server';
import BotonControlado from './boton-controlado';

export const metadata = { title: 'Revisión de comprobantes | De Todo Un Poquito' };

// Misma pantalla que estaba en /admin/ingreso/revision, ahora dentro del panel.
// Fase 3: agregar descuento, IVA, percepciones y retenciones por renglón.
export default async function Page() {
  const { rol, sb } = await usuarioActual();
  if (rol !== 'administrador') redirect('/panel');
  // Archivos de Drive leídos que quedaron "en revisión" sin comprobante: no figuran en la lista de comprobantes, se muestran acá.
  const { data: archivos } = await sb.from("archivos_procesados")
    .select("id_archivo_drive,nombre,fecha_documento").eq("estado", "revision").is("id_comprobante", null)
    .order("fecha_documento", { ascending: false, nullsFirst: false });
  return (
    <>
      {(archivos ?? []).length > 0 && (
        <section className="mb-4 rounded-lg border border-line bg-panel p-3 text-sm">
          <p className="font-semibold">Archivos sin comprobante ({archivos!.length})</p>
          <p className="mb-2 text-xs text-muted">Se leyeron desde Drive pero no se generó el comprobante. Abrilos y cargalos a mano (Cargar documentos) o volvé a procesarlos.</p>
          <ul className="space-y-1">
            {archivos!.map((a) => (
              <li key={a.id_archivo_drive} className="flex flex-wrap items-center gap-2">
                <a className="underline" target="_blank" rel="noopener noreferrer" href={`https://drive.google.com/file/d/${a.id_archivo_drive}/view`}>{a.nombre ?? a.id_archivo_drive}</a>
                <span className="text-xs text-muted">{a.fecha_documento ?? "sin fecha"}</span>
                <BotonControlado id={a.id_archivo_drive} />
              </li>
            ))}
          </ul>
        </section>
      )}
      <RevisionComprobantes />
    </>
  );
}
