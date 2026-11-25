import Link from "next/link";
import { redirect } from "next/navigation";
import { usuarioActual } from "@/lib/supabase/server";

export const metadata = { title: "Laboratorio | De Todo Un Poquito" };

// Pantallas en prueba, sólo para administradores. Cuando se terminan, se promueven al menú.
const EN_PRUEBA = [
  { href: "/panel/ingreso/revision", titulo: "Revisión de comprobantes", detalle: "Aprobar o revisar con efectos de cuenta corriente y stock. Falta sumar descuento, IVA, percepciones y retenciones." },
  { href: "/panel/ingreso/comprobantes", titulo: "Comprobantes", detalle: "Lista completa con cuenta, stock y descuento. Ya está en el menú." },
  { href: "/panel/ingreso/historial", titulo: "Importar historial de ingresos", detalle: "Subir la planilla con el total acumulado por producto, resolver sin match y reimportar." },
  { href: "/panel/ingreso/aplicar-cta-cte", titulo: "Aplicar a cuenta corriente", detalle: "Imputar comprobantes aprobados que quedaron pendientes." },
  { href: "/panel/comprobantes-recibidos", titulo: "Comprobantes recibidos", detalle: "Borrador de la grilla con efectos y aprobación." },
  { href: "/panel/proveedores-vista", titulo: "Vista de proveedores", detalle: "Consulta de proveedores y saldos (sólo lectura)." },
  { href: "/panel/gestor-precios", titulo: "Gestor de precios", detalle: "Aumentos masivos por proveedor o categoría." },
  { href: "/panel/imagenes", titulo: "Confirmar imágenes", detalle: "Elegir entre las fotos candidatas de cada producto (y ver los que no tienen imagen). No es el control de fotos del OCR. Fuera del menú." },
  { href: "/panel/laboratorio/listas-drive", titulo: "Listas de precios en Drive", detalle: "Encabezado de cada lista (cuál columna es X) y archivo de las listas viejas en Descartes/." },
  { href: "/panel/crecimiento", titulo: "Recomendaciones", detalle: "Sugerencias para clientes. Fuera del menú (limpieza de pantallas)." },
];

// Operativas: no tienen entrada en el menú, se abren desde Drive, botones o pestañas.
const VIA_DRIVE = [
  { href: "/panel/ingreso", titulo: "Ingreso de mercadería", detalle: "Carga manual de compras." },
  { href: "/panel/ingreso/ingresos", titulo: "Ingresos, planilla", detalle: "Renglones con IVA, percepciones, total, stock y resultado + export CSV." },
  { href: "/panel/mapeo", titulo: "Mapeo de items", detalle: "Vincular descripciones del proveedor con productos." },
  { href: "/panel/revision", titulo: "Revisión (versión nueva)", detalle: "Revisión con ítems y efectos, accesible desde Drive." },
  { href: "/panel/compras", titulo: "Comprobantes (versión vieja)", detalle: "Grilla y edición de comprobantes desde Drive." },
  { href: "/panel/proveedores", titulo: "Proveedores", detalle: "Comprobantes por proveedor y saldos." },
  { href: "/panel/ventas?tab=pedidos", titulo: "Pedidos web", detalle: "Pestaña de Ventas." },
  { href: "/panel/etiquetas", titulo: "Etiquetas", detalle: "Botón Etiquetas en Productos." },
  { href: "/panel/catalogo", titulo: "Catálogo", detalle: "Botón Catálogo en Productos." },
  { href: "/panel/ofertas", titulo: "Ofertas", detalle: "Botón Oferta en Productos." },
  { href: "/panel/stock/nuevo", titulo: "Alta de stock/producto", detalle: "Desde la edición de comprobantes." },
];

const REDIRIGE = [
  { href: "/admin/ingreso/revision", titulo: "/admin/* (rutas viejas)", detalle: "Todas redirigen a su equivalente del panel." },
  { href: "/panel/costos", titulo: "Análisis de costos (retirada)", detalle: "Redirige a Costos desde comprobantes." },
  { href: "/panel/validacion-costos", titulo: "Validación de costos (retirada)", detalle: "Redirige a Costos desde comprobantes." },
  { href: "/panel/ingreso/confirmar-stock", titulo: "Confirmar stock real (unificada)", detalle: "Redirige a Stock rápido." },
  { href: "/panel/stock", titulo: "Stock (unificada)", detalle: "Redirige a Producto venta." },
];

function Card({ href, titulo, detalle }: { href: string; titulo: string; detalle: string }) {
  return (
    <Link href={href} className="rounded-xl border border-line bg-panel p-4 transition hover:bg-hover">
      <p className="font-semibold">{titulo}</p>
      <p className="mt-1 text-sm text-muted">{detalle}</p>
    </Link>
  );
}

export default async function Page() {
  const { rol } = await usuarioActual();
  if (rol !== "administrador") redirect("/panel");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold">Laboratorio</h1>
        <p className="mt-1 max-w-3xl text-sm text-muted">
          Mapa del sistema: todo lo que existe, en un solo lugar. Nada del panel queda fuera de esta vista.
        </p>
        <Link href="/panel/laboratorio/vistas" className="mt-2 inline-block text-sm font-semibold underline">
          Armador de vistas (columnas de Producto / Ingresos / Lista) →
        </Link>
        <br />
        <Link href="/panel/vistas/producto" className="mt-2 inline-block text-sm underline">
          Producto · vista nueva →
        </Link>
        <Link href="/panel/vistas/proveedor" className="ml-4 mt-2 inline-block text-sm underline">
          Proveedor · vista nueva →
        </Link>
        <Link href="/panel/vistas/ingresos" className="ml-4 mt-2 inline-block text-sm underline">
          Ingresos · vista nueva →
        </Link>
        <Link href="/panel/vistas/lista" className="ml-4 mt-2 inline-block text-sm underline">
          Lista · vista nueva →
        </Link>
        <Link href="/panel/vistas/comprobantes" className="ml-4 mt-2 inline-block text-sm underline">
          Comprobantes · vista nueva →
        </Link>
      </div>

      <section>
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">En prueba (pueden cambiar)</h2>
        <div className="mt-2 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {EN_PRUEBA.map((p) => <Card key={p.href} {...p} />)}
        </div>
      </section>

      <section>
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">Operativas vía Drive, botones o pestañas</h2>
        <div className="mt-2 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {VIA_DRIVE.map((p) => <Card key={p.href} {...p} />)}
        </div>
      </section>

      <section>
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">Rutas viejas (redirigen)</h2>
        <div className="mt-2 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {REDIRIGE.map((p) => <Card key={p.href} {...p} />)}
        </div>
      </section>
    </div>
  );
}
