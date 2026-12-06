// Nueva vista de proveedores (solo lectura): lista de proveedores y, por cada uno, sus comprobantes
// (base de datos) y los archivos de sus carpetas en Drive (comprobantes y pagos).
import Link from "next/link";
import { redirect } from "next/navigation";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { usuarioActual } from "@/lib/supabase/server";
import { listarHijos, type ArchivoDrive } from "@/lib/google-drive";

// IDs de las carpetas de Drive (no son secretos).
const CARPETA_PROVEEDORES = "1nWyhew24-ncPnjTNdFjL24IkuRBl-C0N";
const CARPETA_PAGOS = "1wBQrQaX8LKaTKXnFkc-l0z9dLQ4apXHS";

const norm = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");

// Coincidencia de carpeta con proveedor: nombre igual, o el nombre de la carpeta (4+ letras) contenido en la razón social.
function coincide(carpeta: string, razon: string) {
  const c = norm(carpeta), r = norm(razon);
  return c === r || (c.length >= 4 && r.includes(c));
}

const money = (n: number | null | undefined) =>
  n == null ? "—" : Number(n).toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default async function ProveedoresVista({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const u = await usuarioActual();
  if (!u.user) redirect("/login");
  if (u.rol !== "administrador") redirect("/panel");

  const { id } = await searchParams;
  const admin = supabaseAdmin();

  const [{ data: proveedores }, { data: cuentas }] = await Promise.all([
    admin.from("proveedores").select("id_proveedor, razon_social, cuit, estado").order("razon_social"),
    admin.from("cuentas_proveedor").select("id_proveedor, saldo_deuda"),
  ]);
  const saldo = new Map((cuentas ?? []).map((c) => [c.id_proveedor, Number(c.saldo_deuda)]));
  const seleccionado = id ? (proveedores ?? []).find((p) => String(p.id_proveedor) === id) : undefined;

  let comprobantes: any[] = [];
  let carpetasDrive: { nombre: string; archivos: ArchivoDrive[] }[] = [];
  let carpetasPagos: { nombre: string; archivos: ArchivoDrive[] }[] = [];
  let errorDrive: string | null = null;

  if (seleccionado) {
    const { data } = await admin
      .from("comprobantes_compra")
      .select("id_comprobante, tipo_comprobante, numero_comprobante, fecha_comprobante, total_comprobante, estado, imputa_cta_cte, imputa_stock, id_archivo_drive")
      .eq("id_proveedor", seleccionado.id_proveedor)
      .order("fecha_comprobante", { ascending: false });
    comprobantes = data ?? [];
    try {
      const [prov, pagos] = await Promise.all([listarHijos(CARPETA_PROVEEDORES), listarHijos(CARPETA_PAGOS)]);
      const sub = async (carpetas: { id: string; name: string }[]) =>
        Promise.all(
          carpetas
            .filter((c) => coincide(c.name, seleccionado.razon_social))
            .map(async (c) => ({ nombre: c.name, archivos: (await listarHijos(c.id)).archivos })),
        );
      carpetasDrive = await sub(prov.carpetas);
      carpetasPagos = await sub(pagos.carpetas);
    } catch (e) {
      errorDrive = e instanceof Error ? e.message : "No pude leer Drive.";
    }
  }

  return (
    <main className="p-4 md:p-6 max-w-6xl mx-auto">
      <h1 className="text-2xl font-semibold mb-1">Vista de proveedores</h1>
      <p className="text-sm text-gray-500 mb-4">Solo lectura. Saldo de la base, comprobantes de la base y archivos de Drive.</p>

      {!seleccionado ? (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="text-left border-b"><th className="py-2">Proveedor</th><th>CUIT</th><th>Estado</th><th className="text-right">Saldo</th></tr></thead>
            <tbody>
              {(proveedores ?? []).map((p) => (
                <tr key={p.id_proveedor} className="border-b hover:bg-gray-50">
                  <td className="py-2"><Link className="underline" href={`/panel/proveedores-vista?id=${p.id_proveedor}`}>{p.razon_social}</Link></td>
                  <td>{p.cuit ?? "—"}</td>
                  <td>{p.estado}</td>
                  <td className="text-right">{money(saldo.get(p.id_proveedor))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <section>
          <Link className="text-sm underline" href="/panel/proveedores-vista">← Todos los proveedores</Link>
          <h2 className="text-xl font-semibold mt-2">{seleccionado.razon_social}</h2>
          <p className="text-sm mb-4">CUIT {seleccionado.cuit ?? "—"} · Saldo {money(saldo.get(seleccionado.id_proveedor))}</p>

          <h3 className="font-semibold mt-4 mb-1">Comprobantes en la base ({comprobantes.length})</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left border-b"><th className="py-1">Fecha</th><th>Tipo</th><th>Número</th><th className="text-right">Total</th><th>Estado</th><th>Cta cte</th><th>Stock</th></tr></thead>
              <tbody>
                {comprobantes.map((c) => (
                  <tr key={c.id_comprobante} className="border-b">
                    <td className="py-1">{c.fecha_comprobante}</td>
                    <td>{c.tipo_comprobante}</td>
                    <td>{c.numero_comprobante}</td>
                    <td className="text-right">{money(c.total_comprobante)}</td>
                    <td>{c.estado}</td>
                    <td>{c.imputa_cta_cte ? "sí" : "no"}</td>
                    <td>{c.imputa_stock ? "sí" : "no"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <h3 className="font-semibold mt-6 mb-1">Drive: carpeta de comprobantes</h3>
          {errorDrive && <p className="text-sm text-neutral-700">{errorDrive}</p>}
          {!errorDrive && carpetasDrive.length === 0 && <p className="text-sm text-gray-500">No hay carpeta en Proveedores que coincida con este nombre.</p>}
          {carpetasDrive.map((c) => (
            <div key={c.nombre} className="mb-3">
              <p className="text-sm font-medium">{c.nombre} ({c.archivos.length} archivos)</p>
              <ul className="text-sm list-disc pl-5">{c.archivos.map((a) => <li key={a.id}>{a.name}</li>)}</ul>
            </div>
          ))}

          <h3 className="font-semibold mt-6 mb-1">Drive: carpeta de pagos</h3>
          {!errorDrive && carpetasPagos.length === 0 && <p className="text-sm text-gray-500">No hay carpeta de pagos que coincida con este nombre.</p>}
          {carpetasPagos.map((c) => (
            <div key={c.nombre} className="mb-3">
              <p className="text-sm font-medium">{c.nombre} ({c.archivos.length} archivos)</p>
              <ul className="text-sm list-disc pl-5">{c.archivos.map((a) => <li key={a.id}>{a.name}</li>)}</ul>
            </div>
          ))}
        </section>
      )}
    </main>
  );
}
