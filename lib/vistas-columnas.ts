// Catálogo único de columnas de las 3 vistas que armó Ly.
// Las claves son estables: se guardan en `configuracion` (vistas_columnas_<tabla>).
export type ColumnaDef = { key: string; label: string; grupo?: "calculada" | "actual" | "accion" };

export const TABLAS = ["producto", "ingresos", "lista", "proveedor"] as const;
export type Tabla = (typeof TABLAS)[number];

export const CATALOGOS: Record<Tabla, ColumnaDef[]> = {
  producto: [
    { key: "sku", label: "Sku" },
    { key: "id_producto", label: "IdProducto" },
    { key: "producto", label: "Producto" },
    { key: "costo", label: "Costo" },
    { key: "descuento", label: "Descuento" },
    { key: "imp_desc", label: "ImpDesc", grupo: "calculada" },
    { key: "iva", label: "Iva" },
    { key: "imp_iva", label: "ImpIva", grupo: "calculada" },
    { key: "piibb", label: "PIibb" },
    { key: "imp_piibb", label: "ImpPIibb", grupo: "calculada" },
    { key: "piva", label: "Piva" },
    { key: "imp_piva", label: "ImpPiva", grupo: "calculada" },
    { key: "total", label: "Total", grupo: "calculada" },
    { key: "stmin", label: "StMin" },
    { key: "ingresos", label: "Ingresos" },
    { key: "stock", label: "Stock" },
    { key: "stock_confirmado", label: "StockConfirmado" },
    { key: "vencimiento", label: "Vencimiento" },
    { key: "compra", label: "Compra" },
    { key: "id_proveedor", label: "IdProveedor" },
    { key: "id_marca", label: "IdMarca" },
    { key: "id_categoria", label: "IdCategoria" },
    { key: "marg_pub", label: "MargPub", grupo: "calculada" },
    { key: "marg_rev", label: "MargRev", grupo: "calculada" },
    { key: "margofe", label: "MargOfe", grupo: "calculada" },
    { key: "cantidad", label: "Cantidad" },
    { key: "id_unid_med", label: "IdUnidMed" },
    { key: "id_fracciones", label: "IdFracciones" },
    { key: "unid_factor", label: "UnidFactor" },
    { key: "web", label: "Web" },
    { key: "imagen", label: "Imagen" },
    { key: "id_seccion", label: "IdSeccion" },
    { key: "descripcion", label: "Descripcion" },
    { key: "precio_publico", label: "PrecioPublico" },
    { key: "precio_reventa", label: "PrecioReventa" },
    { key: "precio_oferta", label: "PrecioOferta" },
    { key: "ean", label: "EAN" },
    { key: "ultima_modificacion", label: "UltimaModificacion" },
    { key: "usuario", label: "Usuario" },
    { key: "estado", label: "Estado (Activo si/no)" },
    { key: "fecha_alta", label: "FechaAlta" },
    { key: "borrar_editar", label: "Borrar/Editar", grupo: "accion" },
    { key: "insumo", label: "Insumo" },
  ],
  ingresos: [
    { key: "id_ingreso", label: "IdIngreso" },
    { key: "id_producto", label: "IdProducto" },
    { key: "producto", label: "Producto" },
    { key: "icantidad", label: "ICantidad" },
    { key: "unit_costo", label: "UnitCosto" },
    { key: "descuento", label: "Descuento" },
    { key: "iva", label: "Iva" },
    { key: "piibb", label: "PIibb" },
    { key: "piva", label: "Piva" },
    { key: "unit_total", label: "UnitTotal" },
    { key: "vencimiento", label: "Vencimiento" },
    { key: "proveedor", label: "Proveedor" },
    { key: "comprobante", label: "Comprobante" },
    { key: "fecha", label: "Fecha" },
    { key: "usuario", label: "Usuario" },
    { key: "fecha_u", label: "FechaU" },
    { key: "ean", label: "EAN" },
    { key: "act_unit_costo", label: "ActUnitCosto", grupo: "actual" },
    { key: "act_descuento", label: "ActDescuento", grupo: "actual" },
    { key: "act_iva", label: "ActIva", grupo: "actual" },
    { key: "act_piibb", label: "ActPIibb", grupo: "actual" },
    { key: "act_piva", label: "ActPiva", grupo: "actual" },
    { key: "act_unit_total", label: "ActUnitTotal", grupo: "actual" },
    { key: "act_id_proveedor", label: "ActIdProveedor", grupo: "actual" },
    { key: "insumo", label: "Insumo", grupo: "actual" },
    { key: "estado", label: "Estado" },
    { key: "tipo_comp", label: "TipoComp" },
    { key: "total", label: "Total", grupo: "calculada" },
    { key: "efecto", label: "Efecto" },
    { key: "nota", label: "Nota" },
  ],
  lista: [
    { key: "check", label: "☑ Marcar", grupo: "accion" },
    { key: "id_lista", label: "IdLista" },
    { key: "id_producto", label: "IdProducto" },
    { key: "producto", label: "Producto" },
    { key: "unit_costo", label: "UnitCosto" },
    { key: "descuento", label: "Descuento" },
    { key: "iva", label: "Iva" },
    { key: "piibb", label: "PIibb" },
    { key: "piva", label: "Piva" },
    { key: "unit_total", label: "UnitTotal" },
    { key: "proveedor", label: "Proveedor" },
    { key: "lista", label: "Lista" },
    { key: "fecha", label: "Fecha" },
    { key: "usuario", label: "Usuario" },
    { key: "fecha_u", label: "FechaU" },
    { key: "ean", label: "EAN" },
    { key: "unit_costo_act", label: "UnitCostoAct", grupo: "actual" },
    { key: "descuento_act", label: "DescuentoAct", grupo: "actual" },
    { key: "iva_act", label: "IvaAct", grupo: "actual" },
    { key: "piibb_act", label: "PIibbAct", grupo: "actual" },
    { key: "piva_act", label: "PivaAct", grupo: "actual" },
    { key: "unit_total_act", label: "UnitTotalAct", grupo: "actual" },
    { key: "id_proveedor", label: "IdProveedor", grupo: "actual" },
    { key: "insumo", label: "Insumo", grupo: "actual" },
    { key: "estado", label: "Estado" },
  ],
  proveedor: [
    { key: "id_proveedor", label: "IdProveedor" },
    { key: "proveedor", label: "Proveedor" },
    { key: "cuit", label: "Cuit" },
    { key: "telefono", label: "Telefono" },
    { key: "celular", label: "Celular" },
    { key: "mail", label: "Mail" },
    { key: "contacto", label: "Contacto" },
    { key: "nota", label: "Nota" },
    { key: "alta", label: "Alta" },
    { key: "estado", label: "Estado" },
    { key: "saldo", label: "Saldo" },
    { key: "fecha", label: "Fecha (del saldo)" },
    { key: "modificacion", label: "Modificacion" },
    { key: "usuario", label: "Usuario" },
  ],
};

export type Visibilidad = "publica" | "privada" | "ambas";
export type ColumnaConfig = { key: string; editable: boolean; visibilidad: Visibilidad };

export function normalizarConfig(raw: unknown, tabla: Tabla): ColumnaConfig[] {
  const validas = new Set(CATALOGOS[tabla].map((c) => c.key));
  const arr = Array.isArray(raw) ? raw : [];
  return arr
    .map((x) => typeof x === "string"
      ? { key: x, editable: false, visibilidad: "ambas" as Visibilidad }
      : x as Partial<ColumnaConfig>)
    .filter((x) => !!x && typeof x.key === "string" && validas.has(x.key))
    .map((x) => ({
      key: x.key!,
      editable: x.editable === true,
      visibilidad: (["publica", "privada", "ambas"] as string[]).includes(String(x.visibilidad))
        ? x.visibilidad as Visibilidad : "ambas",
    }));
}

export const claveConfig = (tabla: Tabla) => `vistas_columnas_${tabla}`;
