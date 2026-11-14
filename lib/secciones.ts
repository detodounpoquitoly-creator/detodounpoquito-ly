// Secciones del panel que se pueden habilitar o quitar a cada vendedor.
// El administrador siempre tiene todas. Las claves deben coincidir con la base (perfiles.permisos).
export const SECCIONES = [
  { k: "productos", href: "/panel/productos", label: "Productos y stock" },
  // "stock" sigue siendo un permiso (consulta de productos y stock) pero ya no es una entrada aparte del menú.
  { k: "stock", href: "/panel/productos", label: "Stock (solo consulta)", menu: false },
  { k: "ventas", href: "/panel/ventas", label: "Ventas" },
  // "pedidos" es una pestaña de Ventas (Pedidos web y Registro): no tiene entrada propia en el menú.
  { k: "pedidos", href: "/panel/ventas?tab=pedidos", label: "Pedidos web (en Ventas)", menu: false },
  // "ofertas" es un permiso: el botón Oferta de Productos lleva a /panel/ofertas. No aparece en el menú.
  { k: "ofertas", href: "/panel/ofertas", label: "Ofertas (botón Oferta en Productos y stock)", menu: false },
  // Ingreso, Comprobantes y Proveedores se abren desde los botones de Drive (sin entrada propia en el menú).
  { k: "ingreso", href: "/panel/ingreso", label: "Ingreso de mercadería", menu: false },
  { k: "drive", href: "/panel/drive", label: "Drive" },
  { k: "compras", href: "/panel/compras", label: "Comprobantes", menu: false },
  { k: "proveedores", href: "/panel/proveedores", label: "Proveedores", menu: false },
  { k: "propuestas", href: "/panel/propuestas", label: "Propuestas de compra" },
] as const;

export type Seccion = (typeof SECCIONES)[number]["k"];

// Casilleros de la pantalla Productos que se pueden habilitar por vendedor (se guardan en perfiles.permisos).
export const CAMPOS_PRODUCTO = [
  { k: "productos.datos", label: "Nombre, código, categoría, marca, descripción, IVA y fraccionado" },
  { k: "productos.imagen", label: "Imagen" },
  { k: "productos.stock", label: "Stock rápido y stock mínimo" },
  { k: "productos.publicar", label: "Publicar / ocultar y activar / desactivar" },
  { k: "productos.precios", label: "Editar precio público y de reventa" },
  { k: "productos.costos", label: "Ver y editar costos y márgenes" },
] as const;
export type CampoProducto = (typeof CAMPOS_PRODUCTO)[number]["k"];
