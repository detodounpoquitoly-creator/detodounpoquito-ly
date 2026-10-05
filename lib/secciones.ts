// Secciones del panel que se pueden habilitar o quitar a cada vendedor.
// El administrador siempre tiene todas. Las claves deben coincidir con la base (perfiles.permisos).
export const SECCIONES = [
  { k: "stock", href: "/panel/stock", label: "Stock" },
  { k: "ventas", href: "/panel/ventas", label: "Ventas" },
  { k: "pedidos", href: "/panel/pedidos", label: "Pedidos web" },
  { k: "productos", href: "/panel/productos", label: "Productos" },
  { k: "ofertas", href: "/panel/ofertas", label: "Ofertas" },
  { k: "ingreso", href: "/panel/ingreso", label: "Ingreso de mercadería" },
  { k: "compras", href: "/panel/compras", label: "Compras" },
  { k: "proveedores", href: "/panel/proveedores", label: "Proveedores" },
  { k: "propuestas", href: "/panel/propuestas", label: "Propuestas de compra" },
] as const;

export type Seccion = (typeof SECCIONES)[number]["k"];
