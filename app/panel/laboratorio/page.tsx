import Link from "next/link";
import { redirect } from "next/navigation";
import { usuarioActual } from "@/lib/supabase/server";

export const metadata = { title: "Laboratorio | De Todo Un Poquito" };

type Item = { href: string; titulo: string; detalle: string };

// Pantallas del menú lateral.
const MENU: Item[] = [
  { href: "/panel", titulo: "Inicio", detalle: "Pantalla principal del panel." },
  { href: "/panel/asistente", titulo: "Asistente", detalle: "Asistente del panel." },
  { href: "/panel/ayuda", titulo: "Ayuda", detalle: "Guía de uso del panel." },
  { href: "/panel/apariencia", titulo: "Apariencia", detalle: "Colores, imágenes y aspecto de la tienda." },
  { href: "/panel/cargadedocumentos", titulo: "Cargar documentos", detalle: "Carga manual de comprobantes y listas." },
  { href: "/panel/ingreso/costos", titulo: "Costos de comprobantes", detalle: "Comparar costos de comprobantes contra el costo actual." },
  { href: "/panel/productos", titulo: "Producto venta", detalle: "Vista vieja de productos y precios." },
  { href: "/panel/propuestas", titulo: "Propuestas de compra $", detalle: "Propuestas de compra a proveedores." },
  { href: "/panel/stock-rapido", titulo: "Stock rápido", detalle: "Confirmar stock real." },
  { href: "/panel/usuarios", titulo: "Usuarios y permisos", detalle: "Roles y permisos de vendedores." },
  { href: "/panel/ventas", titulo: "Ventas", detalle: "Ventas, pedidos web y Drive en pestañas." },
];

// Vistas nuevas configurables desde el Armador.
const VISTAS: Item[] = [
  { href: "/panel/laboratorio/vistas", titulo: "Armador de vistas", detalle: "Columnas de Producto / Ingresos / Lista / Proveedor / Tienda / Menú." },
  { href: "/panel/vistas/comprobantes", titulo: "Comprobantes · vista nueva", detalle: "Comprobantes con columnas configurables." },
  { href: "/panel/vistas/ingresos", titulo: "Ingresos · vista nueva", detalle: "Renglones de ingresos con columnas configurables." },
  { href: "/panel/vistas/lista", titulo: "Lista · vista nueva", detalle: "Lista de precios con columnas configurables." },
  { href: "/panel/vistas/producto", titulo: "Producto · vista nueva", detalle: "Productos con columnas configurables." },
  { href: "/panel/vistas/proveedor", titulo: "Proveedor · vista nueva", detalle: "Proveedores con columnas configurables." },
];

// Pantallas en prueba, sólo para administradores. Cuando se terminan, se promueven al menú.
const EN_PRUEBA: Item[] = [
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
const VIA_DRIVE: Item[] = [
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
  { href: "/panel/drive", titulo: "Drive", detalle: "Pestaña de Ventas / conexión con Drive." },
  { href: "/panel/productos/nuevo", titulo: "Alta de producto", detalle: "Botón Nuevo en Productos." },
  { href: "/panel/asistente/entrenamiento", titulo: "Entrenamiento del asistente", detalle: "Memoria del asistente: aprobar comandos." },
  { href: "/panel/ingreso/revision/[id]", titulo: "Detalle de comprobante", detalle: "Se abre desde Revisión de comprobantes o Cargar documentos." },
  { href: "/panel/saphirus-stock", titulo: "Saphirus/Walker · stock", detalle: "El vendedor sube el catálogo y el administrador aprueba el reemplazo del stock genérico." },
  { href: "/panel/saphirus-catalogo", titulo: "Saphirus/Walker · Catálogo Stock", detalle: "Tarjetas editables por aroma: cantidad, foto, aroma, nombre, marca, EAN y SKU." },
];

const REDIRIGE: Item[] = [
  { href: "/admin/ingreso/revision", titulo: "/admin/* (rutas viejas)", detalle: "Todas redirigen a su equivalente del panel." },
  { href: "/panel/costos", titulo: "Análisis de costos (retirada)", detalle: "Redirige a Costos desde comprobantes." },
  { href: "/panel/validacion-costos", titulo: "Validación de costos (retirada)", detalle: "Redirige a Costos desde comprobantes." },
  { href: "/panel/ingreso/confirmar-stock", titulo: "Confirmar stock real (unificada)", detalle: "Redirige a Stock rápido." },
  { href: "/panel/stock", titulo: "Stock (unificada)", detalle: "Redirige a Producto venta." },
  { href: "/panel/pedidos", titulo: "Pedidos (unificada)", detalle: "Redirige a la pestaña Pedidos de Ventas." },
];

const SECCIONES: { titulo: string; items: Item[] }[] = [
  { titulo: "Menú", items: MENU },
  { titulo: "Vistas nuevas (configurables)", items: VISTAS },
  { titulo: "En prueba (pueden cambiar)", items: EN_PRUEBA },
  { titulo: "Operativas vía Drive, botones o pestañas", items: VIA_DRIVE },
  { titulo: "Rutas viejas (redirigen)", items: REDIRIGE },
];

const ordenar = (xs: Item[]) => [...xs].sort((a, b) => a.titulo.localeCompare(b.titulo, "es"));

function Card({ href, titulo, detalle }: Item) {
  const cuerpo = (
    <>
      <p className="font-semibold">{titulo}</p>
      <p className="mt-1 text-sm text-muted">{detalle}</p>
    </>
  );
  // Rutas con parámetro ([id]) no tienen link directo.
  if (href.includes("[")) return <div className="rounded-xl border border-line bg-panel p-4">{cuerpo}</div>;
  return <Link href={href} className="rounded-xl border border-line bg-panel p-4 transition hover:bg-hover">{cuerpo}</Link>;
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
      </div>
      {SECCIONES.map((s) => (
        <section key={s.titulo}>
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">{s.titulo} ({s.items.length})</h2>
          <div className="mt-2 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {ordenar(s.items).map((p) => <Card key={p.href} {...p} />)}
          </div>
        </section>
      ))}
    </div>
  );
}
