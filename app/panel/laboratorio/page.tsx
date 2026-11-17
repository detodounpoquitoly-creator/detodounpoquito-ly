import Link from "next/link";
import { redirect } from "next/navigation";
import { usuarioActual } from "@/lib/supabase/server";

export const metadata = { title: "Laboratorio | De Todo Un Poquito" };

// Pantallas en prueba, sólo para administradores. Acá van las que todavía no
// están listas para el menú principal; cuando se terminan, se promueven.
const PANTALLAS = [
  { href: "/panel/ingreso/revision", titulo: "Revisión de comprobantes", detalle: "Aprobar o revisar con efectos de cuenta corriente y stock. Falta sumar descuento, IVA, percepciones y retenciones." },
  { href: "/panel/ingreso/comprobantes", titulo: "Comprobantes", detalle: "Lista completa con cuenta, stock y descuento." },
  { href: "/panel/ingreso/historial", titulo: "Importar historial de ingresos", detalle: "Subir la planilla con el total acumulado por producto." },
  { href: "/panel/ingreso/aplicar-cta-cte", titulo: "Aplicar a cuenta corriente", detalle: "Imputar comprobantes aprobados que quedaron pendientes." },
  { href: "/panel/comprobantes-recibidos", titulo: "Comprobantes recibidos", detalle: "Borrador de la grilla con efectos y aprobación." },
  { href: "/panel/proveedores-vista", titulo: "Vista de proveedores", detalle: "Consulta de proveedores y saldos (sólo lectura)." },
  { href: "/panel/gestor-precios", titulo: "Gestor de precios", detalle: "Aumentos masivos por proveedor o categoría." },
];

export default async function Page() {
  const { rol } = await usuarioActual();
  if (rol !== "administrador") redirect("/panel");
  return (
    <div>
      <h1 className="text-xl font-bold">Laboratorio</h1>
      <p className="mt-1 max-w-2xl text-sm text-muted">
        Pantallas en prueba: pueden cambiar o desaparecer. Sólo las ve el administrador.
      </p>
      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        {PANTALLAS.map((p) => (
          <Link key={p.href} href={p.href} className="rounded-xl border border-line bg-panel p-4 transition hover:bg-hover">
            <p className="font-semibold">{p.titulo}</p>
            <p className="mt-1 text-sm text-muted">{p.detalle}</p>
          </Link>
        ))}
      </div>
    </div>
  );
}
