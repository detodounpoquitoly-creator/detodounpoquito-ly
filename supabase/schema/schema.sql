-- Esquema public del proyecto Supabase dmnqrjuhqeranentmnsb, leído del catálogo de Postgres el 2026-10-24.
-- Referencia de solo lectura (equivalente a 'supabase db dump --schema-only' para el esquema public). NO es una migración: no ejecutar.

-- tabla: acciones_item
CREATE TABLE public.acciones_item (
  nombre text NOT NULL,
  creado_en timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT acciones_item_pkey PRIMARY KEY (nombre)
);
ALTER TABLE public.acciones_item ENABLE ROW LEVEL SECURITY;

-- tabla: ajustes_stock
CREATE TABLE public.ajustes_stock (
  id_ajuste integer DEFAULT nextval('ajustes_stock_id_ajuste_seq'::regclass) NOT NULL,
  id_producto integer NOT NULL,
  id_movimiento integer NOT NULL,
  tipo_ajuste character varying(30) NOT NULL,
  cantidad_ajustada numeric(10,2) NOT NULL,
  stock_anterior numeric(10,2) NOT NULL,
  stock_resultante numeric(10,2) NOT NULL,
  motivo text NOT NULL,
  usuario_responsable character varying(150) NOT NULL,
  fecha_registro timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
  CONSTRAINT ajustes_stock_pkey PRIMARY KEY (id_ajuste),
  CONSTRAINT ajustes_stock_id_movimiento_fkey FOREIGN KEY (id_movimiento) REFERENCES movimientos_stock(id_movimiento),
  CONSTRAINT ajustes_stock_id_producto_fkey FOREIGN KEY (id_producto) REFERENCES productos(id_producto)
);
ALTER TABLE public.ajustes_stock ENABLE ROW LEVEL SECURITY;

-- tabla: alertas_stock
CREATE TABLE public.alertas_stock (
  id_alerta integer DEFAULT nextval('alertas_stock_id_alerta_seq'::regclass) NOT NULL,
  id_producto integer NOT NULL,
  stock_minimo numeric(10,2) DEFAULT 0.00 NOT NULL,
  notificar_email boolean DEFAULT false NOT NULL,
  activa boolean DEFAULT true NOT NULL,
  fecha_actualizacion timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
  CONSTRAINT alertas_stock_id_producto_key UNIQUE (id_producto),
  CONSTRAINT alertas_stock_pkey PRIMARY KEY (id_alerta),
  CONSTRAINT alertas_stock_id_producto_fkey FOREIGN KEY (id_producto) REFERENCES productos(id_producto)
);
ALTER TABLE public.alertas_stock ENABLE ROW LEVEL SECURITY;

-- tabla: alias_producto_proveedor
CREATE TABLE public.alias_producto_proveedor (
  id_alias integer DEFAULT nextval('alias_producto_proveedor_id_alias_seq'::regclass) NOT NULL,
  id_proveedor integer NOT NULL,
  descripcion_original text NOT NULL,
  id_producto integer NOT NULL,
  usuario_responsable text DEFAULT 'Ly'::text NOT NULL,
  fecha_creacion timestamp without time zone DEFAULT now() NOT NULL,
  CONSTRAINT alias_producto_proveedor_id_unique UNIQUE (id_producto, id_proveedor),
  CONSTRAINT alias_proveedor_descripcion_unica UNIQUE (id_proveedor, descripcion_original),
  CONSTRAINT alias_producto_proveedor_pkey PRIMARY KEY (id_alias),
  CONSTRAINT alias_producto_proveedor_id_producto_fkey FOREIGN KEY (id_producto) REFERENCES productos(id_producto),
  CONSTRAINT alias_producto_proveedor_id_proveedor_fkey FOREIGN KEY (id_proveedor) REFERENCES proveedores(id_proveedor)
);
ALTER TABLE public.alias_producto_proveedor ENABLE ROW LEVEL SECURITY;

-- tabla: archivos_procesados
CREATE TABLE public.archivos_procesados (
  id_archivo_drive text NOT NULL,
  nombre text NOT NULL,
  tipo_documento text NOT NULL,
  numero_comprobante text,
  fecha_documento date,
  estado text NOT NULL,
  id_proveedor integer,
  id_comprobante integer,
  id_movimiento_cc integer,
  fecha_registro timestamp without time zone DEFAULT now() NOT NULL,
  CONSTRAINT archivos_procesados_pkey PRIMARY KEY (id_archivo_drive),
  CONSTRAINT archivos_procesados_estado_check CHECK ((estado = ANY (ARRAY['pendiente'::text, 'revision'::text, 'procesado'::text]))),
  CONSTRAINT archivos_procesados_tipo_documento_check CHECK ((tipo_documento = ANY (ARRAY['factura'::text, 'pago'::text, 'remito'::text, 'no_valido'::text, 'otro'::text])))
);
ALTER TABLE public.archivos_procesados ENABLE ROW LEVEL SECURITY;

-- tabla: auditoria
CREATE TABLE public.auditoria (
  id_auditoria integer DEFAULT nextval('auditoria_id_auditoria_seq'::regclass) NOT NULL,
  modulo character varying(50) NOT NULL,
  accion character varying(50) NOT NULL,
  descripcion text NOT NULL,
  usuario_responsable character varying(150) NOT NULL,
  datos_anteriores jsonb,
  datos_nuevos jsonb,
  fecha_registro timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
  CONSTRAINT auditoria_pkey PRIMARY KEY (id_auditoria)
);
ALTER TABLE public.auditoria ENABLE ROW LEVEL SECURITY;

-- tabla: clientes
CREATE TABLE public.clientes (
  id_cliente integer DEFAULT nextval('clientes_id_cliente_seq'::regclass) NOT NULL,
  nombre character varying(200) NOT NULL,
  telefono character varying(30),
  email character varying(150),
  cuit_dni character varying(20),
  condicion_iva character varying(30) DEFAULT 'CONSUMIDOR_FINAL'::character varying NOT NULL,
  estado character varying(20) DEFAULT 'ACTIVO'::character varying NOT NULL,
  fecha_creacion timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
  user_id uuid,
  CONSTRAINT clientes_user_id_key UNIQUE (user_id),
  CONSTRAINT clientes_pkey PRIMARY KEY (id_cliente),
  CONSTRAINT clientes_user_id_fkey FOREIGN KEY (user_id) REFERENCES perfiles(id)
);
ALTER TABLE public.clientes ENABLE ROW LEVEL SECURITY;

-- tabla: comprobantes_compra
CREATE TABLE public.comprobantes_compra (
  id_comprobante integer DEFAULT nextval('comprobantes_compra_id_comprobante_seq'::regclass) NOT NULL,
  id_proveedor integer NOT NULL,
  tipo_comprobante character varying(20) NOT NULL,
  numero_comprobante character varying(30) NOT NULL,
  fecha_comprobante date NOT NULL,
  subtotal numeric(14,2) DEFAULT 0.00 NOT NULL,
  total_iva numeric(14,2) DEFAULT 0.00 NOT NULL,
  total_percepciones numeric(14,2) DEFAULT 0.00 NOT NULL,
  total_comprobante numeric(14,2) DEFAULT 0.00 NOT NULL,
  estado character varying(20) DEFAULT 'PENDIENTE'::character varying NOT NULL,
  usuario_responsable character varying(150) NOT NULL,
  fecha_registro timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
  nota_revision text,
  aprobado_por text,
  fecha_aprobacion timestamp without time zone,
  imputa_cta_cte boolean DEFAULT true NOT NULL,
  imputa_stock boolean DEFAULT true NOT NULL,
  cta_cte_aplicada_at timestamp with time zone,
  id_archivo_drive text,
  conciliacion jsonb,
  CONSTRAINT comprobantes_compra_id_proveedor_tipo_comprobante_numero_co_key UNIQUE (id_proveedor, tipo_comprobante, numero_comprobante),
  CONSTRAINT comprobantes_compra_pkey PRIMARY KEY (id_comprobante),
  CONSTRAINT comprobantes_compra_id_proveedor_fkey FOREIGN KEY (id_proveedor) REFERENCES proveedores(id_proveedor)
);
ALTER TABLE public.comprobantes_compra ENABLE ROW LEVEL SECURITY;

-- tabla: configuracion
CREATE TABLE public.configuracion (
  clave text NOT NULL,
  valor text,
  actualizado_en timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT configuracion_pkey PRIMARY KEY (clave)
);
ALTER TABLE public.configuracion ENABLE ROW LEVEL SECURITY;

-- tabla: configuraciones_mapeo
CREATE TABLE public.configuraciones_mapeo (
  id_mapeo integer DEFAULT nextval('configuraciones_mapeo_id_mapeo_seq'::regclass) NOT NULL,
  id_proveedor integer NOT NULL,
  nombre_mapeo character varying(100) NOT NULL,
  tipo_origen character varying(30) NOT NULL,
  columna_codigo character varying(80),
  columna_descripcion character varying(80) NOT NULL,
  columna_cantidad character varying(80),
  columna_precio character varying(80) NOT NULL,
  columna_descuento character varying(80),
  separador_csv character varying(5) DEFAULT ','::character varying,
  fila_inicio integer DEFAULT 1,
  activo boolean DEFAULT true NOT NULL,
  fecha_creacion timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
  CONSTRAINT configuraciones_mapeo_id_proveedor_nombre_mapeo_key UNIQUE (id_proveedor, nombre_mapeo),
  CONSTRAINT configuraciones_mapeo_pkey PRIMARY KEY (id_mapeo),
  CONSTRAINT configuraciones_mapeo_id_proveedor_fkey FOREIGN KEY (id_proveedor) REFERENCES proveedores(id_proveedor)
);
ALTER TABLE public.configuraciones_mapeo ENABLE ROW LEVEL SECURITY;

-- tabla: confirmaciones
CREATE TABLE public.confirmaciones (
  id_confirmacion integer DEFAULT nextval('confirmaciones_id_confirmacion_seq'::regclass) NOT NULL,
  tipo text NOT NULL,
  referencia text NOT NULL,
  propuesta text NOT NULL,
  detalle jsonb DEFAULT '{}'::jsonb NOT NULL,
  estado text DEFAULT 'pendiente'::text NOT NULL,
  respuesta text,
  fecha_creacion timestamp without time zone DEFAULT now() NOT NULL,
  fecha_decision timestamp without time zone,
  CONSTRAINT confirmaciones_pkey PRIMARY KEY (id_confirmacion),
  CONSTRAINT confirmaciones_estado_check CHECK ((estado = ANY (ARRAY['pendiente'::text, 'aprobada'::text, 'rechazada'::text, 'aplicada'::text]))),
  CONSTRAINT confirmaciones_tipo_check CHECK ((tipo = ANY (ARRAY['ASIGNAR_PRODUCTO'::text, 'ALTA_PRODUCTO'::text, 'REACTIVAR_PRODUCTO'::text, 'CAMBIO_PRECIO'::text, 'CONFIRMAR_COSTO'::text, 'ALTA_PROVEEDOR'::text, 'FUNCION_DOCUMENTO'::text, 'LECTURA_DUDOSA'::text, 'DOCUMENTO_FALTANTE'::text, 'FUENTE_PRODUCTO'::text, 'REGLA'::text, 'CARGA_COMPROBANTE'::text])))
);
ALTER TABLE public.confirmaciones ENABLE ROW LEVEL SECURITY;

-- tabla: cuentas_proveedor
CREATE TABLE public.cuentas_proveedor (
  id_cuenta integer DEFAULT nextval('cuentas_proveedor_id_cuenta_seq'::regclass) NOT NULL,
  id_proveedor integer NOT NULL,
  saldo_deuda numeric(14,2) DEFAULT 0.00 NOT NULL,
  fecha_actualizacion timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
  CONSTRAINT cuentas_proveedor_id_proveedor_key UNIQUE (id_proveedor),
  CONSTRAINT cuentas_proveedor_pkey PRIMARY KEY (id_cuenta),
  CONSTRAINT cuentas_proveedor_id_proveedor_fkey FOREIGN KEY (id_proveedor) REFERENCES proveedores(id_proveedor)
);
ALTER TABLE public.cuentas_proveedor ENABLE ROW LEVEL SECURITY;

-- tabla: historial_costos
CREATE TABLE public.historial_costos (
  id_historial integer DEFAULT nextval('historial_costos_id_historial_seq'::regclass) NOT NULL,
  id_producto integer NOT NULL,
  costo_anterior numeric(12,2) NOT NULL,
  costo_nuevo numeric(12,2) NOT NULL,
  origen_cambio character varying(50) NOT NULL,
  usuario_responsable character varying(150) NOT NULL,
  fecha_registro timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
  CONSTRAINT historial_costos_pkey PRIMARY KEY (id_historial),
  CONSTRAINT historial_costos_id_producto_fkey FOREIGN KEY (id_producto) REFERENCES productos(id_producto)
);
ALTER TABLE public.historial_costos ENABLE ROW LEVEL SECURITY;

-- tabla: historial_costos_producto
CREATE TABLE public.historial_costos_producto (
  id_historial bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
  id_producto bigint NOT NULL,
  id_proveedor bigint NOT NULL,
  precio_unitario numeric(10,2) NOT NULL,
  fecha_documento date NOT NULL,
  tipo_fuente character varying(20) NOT NULL,
  numero_documento character varying(50),
  cantidad_unitaria integer,
  descuento_pct numeric(5,2) DEFAULT 0 NOT NULL,
  fecha_registro timestamp with time zone DEFAULT now(),
  CONSTRAINT historial_costos_producto_id_producto_id_proveedor_precio_u_key UNIQUE (id_producto, id_proveedor, precio_unitario, fecha_documento),
  CONSTRAINT historial_costos_producto_pkey PRIMARY KEY (id_historial),
  CONSTRAINT historial_costos_producto_id_producto_id_proveedor_fkey FOREIGN KEY (id_producto, id_proveedor) REFERENCES alias_producto_proveedor(id_producto, id_proveedor)
);
ALTER TABLE public.historial_costos_producto ENABLE ROW LEVEL SECURITY;

-- tabla: historial_precios
CREATE TABLE public.historial_precios (
  id_historial bigint DEFAULT nextval('historial_precios_id_historial_seq'::regclass) NOT NULL,
  id_producto integer NOT NULL,
  precio_anterior numeric(12,2),
  precio_nuevo numeric(12,2) NOT NULL,
  tipo_cambio character varying(50) NOT NULL,
  porcentaje_cambio numeric(5,2),
  margen_anterior numeric(5,2),
  margen_nuevo numeric(5,2),
  fecha_cambio timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
  usuario_responsable character varying(100),
  documento_ref character varying(100),
  motivo text,
  CONSTRAINT historial_precios_pkey PRIMARY KEY (id_historial),
  CONSTRAINT historial_precios_id_producto_fkey FOREIGN KEY (id_producto) REFERENCES productos(id_producto) ON DELETE CASCADE,
  CONSTRAINT historial_precios_tipo_cambio_check CHECK (((tipo_cambio)::text = ANY ((ARRAY['COMPROBANTE'::character varying, 'MANUAL'::character varying, 'AUMENTO_GENERAL'::character varying, 'DESCUENTO'::character varying])::text[])))
);
ALTER TABLE public.historial_precios ENABLE ROW LEVEL SECURITY;

-- tabla: ingresos_sin_confirmar
CREATE TABLE public.ingresos_sin_confirmar (
  id integer DEFAULT nextval('ingresos_sin_confirmar_id_seq'::regclass) NOT NULL,
  id_producto integer NOT NULL,
  cantidad numeric NOT NULL,
  nota text,
  usuario text,
  fecha timestamp with time zone DEFAULT now(),
  CONSTRAINT ingresos_sin_confirmar_pkey PRIMARY KEY (id)
);
ALTER TABLE public.ingresos_sin_confirmar ENABLE ROW LEVEL SECURITY;

-- tabla: items_compra
CREATE TABLE public.items_compra (
  id_item integer DEFAULT nextval('items_compra_id_item_seq'::regclass) NOT NULL,
  id_comprobante integer NOT NULL,
  id_producto integer,
  codigo_proveedor character varying(50),
  descripcion_original character varying(250) NOT NULL,
  cantidad numeric(10,2) NOT NULL,
  precio_unitario numeric(12,2) NOT NULL,
  descuento_pct numeric(5,2) DEFAULT 0.00 NOT NULL,
  importe_total numeric(14,2) NOT NULL,
  estado_coincidencia character varying(20) DEFAULT 'PENDIENTE'::character varying NOT NULL,
  factor_unidad numeric DEFAULT 1 NOT NULL,
  archivo_pdf_url text,
  accion text,
  CONSTRAINT items_compra_pkey PRIMARY KEY (id_item),
  CONSTRAINT items_compra_id_comprobante_fkey FOREIGN KEY (id_comprobante) REFERENCES comprobantes_compra(id_comprobante) ON DELETE CASCADE,
  CONSTRAINT items_compra_id_producto_fkey FOREIGN KEY (id_producto) REFERENCES productos(id_producto)
);
ALTER TABLE public.items_compra ENABLE ROW LEVEL SECURITY;

-- tabla: items_venta
CREATE TABLE public.items_venta (
  id_item_venta integer DEFAULT nextval('items_venta_id_item_venta_seq'::regclass) NOT NULL,
  id_venta integer NOT NULL,
  id_producto integer NOT NULL,
  cantidad numeric(10,2) NOT NULL,
  precio_unitario numeric(12,2) NOT NULL,
  descuento_item_pct numeric(5,2) DEFAULT 0.00 NOT NULL,
  importe_total numeric(14,2) NOT NULL,
  CONSTRAINT items_venta_pkey PRIMARY KEY (id_item_venta),
  CONSTRAINT items_venta_id_producto_fkey FOREIGN KEY (id_producto) REFERENCES productos(id_producto),
  CONSTRAINT items_venta_id_venta_fkey FOREIGN KEY (id_venta) REFERENCES ventas(id_venta) ON DELETE CASCADE
);
ALTER TABLE public.items_venta ENABLE ROW LEVEL SECURITY;

-- tabla: listas_importadas
CREATE TABLE public.listas_importadas (
  id_lista_importada bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
  id_proveedor integer NOT NULL,
  nombre_lista text NOT NULL,
  fecha_lista date NOT NULL,
  usuario_responsable text NOT NULL,
  filas_totales integer DEFAULT 0 NOT NULL,
  resumen jsonb DEFAULT '{}'::jsonb NOT NULL,
  estado_final text NOT NULL,
  fecha_registro timestamp without time zone DEFAULT now() NOT NULL,
  CONSTRAINT listas_importadas_pkey PRIMARY KEY (id_lista_importada),
  CONSTRAINT listas_importadas_estado_check CHECK ((estado_final = ANY (ARRAY['aplicado'::text, 'aplicado_con_errores'::text])))
);
CREATE INDEX listas_importadas_proveedor_idx ON public.listas_importadas USING btree (id_proveedor, fecha_lista DESC);
ALTER TABLE public.listas_importadas ENABLE ROW LEVEL SECURITY;

-- tabla: margenes_categoria
CREATE TABLE public.margenes_categoria (
  id_margen integer DEFAULT nextval('margenes_categoria_id_margen_seq'::regclass) NOT NULL,
  categoria text NOT NULL,
  presentacion text NOT NULL,
  margen numeric(6,2) NOT NULL,
  CONSTRAINT margenes_categoria_categoria_presentacion_key UNIQUE (categoria, presentacion),
  CONSTRAINT margenes_categoria_pkey PRIMARY KEY (id_margen),
  CONSTRAINT margenes_categoria_margen_check CHECK ((margen >= (0)::numeric))
);
ALTER TABLE public.margenes_categoria ENABLE ROW LEVEL SECURITY;

-- tabla: medios_pago
CREATE TABLE public.medios_pago (
  id_medio integer DEFAULT nextval('medios_pago_id_medio_seq'::regclass) NOT NULL,
  nombre character varying(80) NOT NULL,
  tipo character varying(30) NOT NULL,
  activo boolean DEFAULT true NOT NULL,
  CONSTRAINT medios_pago_nombre_key UNIQUE (nombre),
  CONSTRAINT medios_pago_pkey PRIMARY KEY (id_medio)
);
ALTER TABLE public.medios_pago ENABLE ROW LEVEL SECURITY;

-- tabla: movimientos_cuenta_proveedor
CREATE TABLE public.movimientos_cuenta_proveedor (
  id_movimiento_cc integer DEFAULT nextval('movimientos_cuenta_proveedor_id_movimiento_cc_seq'::regclass) NOT NULL,
  id_proveedor integer NOT NULL,
  tipo character varying(30) NOT NULL,
  concepto character varying(200) NOT NULL,
  referencia_id character varying(100),
  importe numeric(14,2) NOT NULL,
  saldo_resultante numeric(14,2) NOT NULL,
  usuario_responsable character varying(150) NOT NULL,
  fecha_operacion date NOT NULL,
  fecha_registro timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
  es_credito boolean DEFAULT false,
  CONSTRAINT movimientos_cuenta_proveedor_pkey PRIMARY KEY (id_movimiento_cc),
  CONSTRAINT movimientos_cuenta_proveedor_id_proveedor_fkey FOREIGN KEY (id_proveedor) REFERENCES proveedores(id_proveedor)
);
ALTER TABLE public.movimientos_cuenta_proveedor ENABLE ROW LEVEL SECURITY;

-- tabla: movimientos_stock
CREATE TABLE public.movimientos_stock (
  id_movimiento integer DEFAULT nextval('movimientos_stock_id_movimiento_seq'::regclass) NOT NULL,
  id_producto integer NOT NULL,
  tipo_movimiento character varying(20) NOT NULL,
  cantidad numeric(10,2) NOT NULL,
  stock_resultante numeric(10,2) NOT NULL,
  origen character varying(50) NOT NULL,
  referencia_id character varying(100),
  usuario_responsable character varying(150) NOT NULL,
  fecha_registro timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
  CONSTRAINT movimientos_stock_pkey PRIMARY KEY (id_movimiento),
  CONSTRAINT movimientos_stock_id_producto_fkey FOREIGN KEY (id_producto) REFERENCES productos(id_producto)
);
ALTER TABLE public.movimientos_stock ENABLE ROW LEVEL SECURITY;

-- tabla: ofertas
CREATE TABLE public.ofertas (
  id_oferta integer GENERATED ALWAYS AS IDENTITY NOT NULL,
  id_producto integer NOT NULL,
  precio_oferta numeric(12,2) NOT NULL,
  desde timestamp with time zone DEFAULT now() NOT NULL,
  hasta timestamp with time zone,
  activa boolean DEFAULT true NOT NULL,
  banner boolean DEFAULT false NOT NULL,
  CONSTRAINT ofertas_pkey PRIMARY KEY (id_oferta),
  CONSTRAINT ofertas_id_producto_fkey FOREIGN KEY (id_producto) REFERENCES productos(id_producto) ON DELETE CASCADE,
  CONSTRAINT ofertas_precio_oferta_check CHECK ((precio_oferta >= (0)::numeric))
);
ALTER TABLE public.ofertas ENABLE ROW LEVEL SECURITY;

-- tabla: pagos
CREATE TABLE public.pagos (
  id_pago integer DEFAULT nextval('pagos_id_pago_seq'::regclass) NOT NULL,
  id_venta integer NOT NULL,
  id_medio integer NOT NULL,
  monto numeric(14,2) NOT NULL,
  referencia_externa character varying(100),
  fecha_registro timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
  CONSTRAINT pagos_pkey PRIMARY KEY (id_pago),
  CONSTRAINT pagos_id_medio_fkey FOREIGN KEY (id_medio) REFERENCES medios_pago(id_medio),
  CONSTRAINT pagos_id_venta_fkey FOREIGN KEY (id_venta) REFERENCES ventas(id_venta)
);
ALTER TABLE public.pagos ENABLE ROW LEVEL SECURITY;

-- tabla: pagos_proveedor
CREATE TABLE public.pagos_proveedor (
  id_pago_prov integer DEFAULT nextval('pagos_proveedor_id_pago_prov_seq'::regclass) NOT NULL,
  id_proveedor integer NOT NULL,
  id_movimiento_cc integer,
  medio_pago character varying(50) NOT NULL,
  monto numeric(14,2) NOT NULL,
  numero_referencia character varying(100),
  fecha_pago date NOT NULL,
  observaciones text,
  usuario_responsable character varying(150) NOT NULL,
  fecha_registro timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
  CONSTRAINT pagos_proveedor_pkey PRIMARY KEY (id_pago_prov),
  CONSTRAINT pagos_proveedor_id_movimiento_cc_fkey FOREIGN KEY (id_movimiento_cc) REFERENCES movimientos_cuenta_proveedor(id_movimiento_cc),
  CONSTRAINT pagos_proveedor_id_proveedor_fkey FOREIGN KEY (id_proveedor) REFERENCES proveedores(id_proveedor)
);
ALTER TABLE public.pagos_proveedor ENABLE ROW LEVEL SECURITY;

-- tabla: perfiles
CREATE TABLE public.perfiles (
  id uuid NOT NULL,
  nombre text,
  telefono text,
  rol text DEFAULT 'cliente'::text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  permisos text[] DEFAULT '{}'::text[] NOT NULL,
  email text,
  CONSTRAINT perfiles_pkey PRIMARY KEY (id),
  CONSTRAINT perfiles_id_fkey FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE,
  CONSTRAINT perfiles_permisos_validos CHECK ((permisos <@ ARRAY['stock'::text, 'ventas'::text, 'pedidos'::text, 'productos'::text, 'ofertas'::text, 'ingreso'::text, 'compras'::text, 'proveedores'::text, 'propuestas'::text, 'productos.datos'::text, 'productos.imagen'::text, 'productos.stock'::text, 'productos.publicar'::text, 'productos.precios'::text, 'productos.costos'::text])),
  CONSTRAINT perfiles_rol_check CHECK ((rol = ANY (ARRAY['cliente'::text, 'vendedor'::text, 'administrador'::text])))
);
ALTER TABLE public.perfiles ENABLE ROW LEVEL SECURITY;

-- tabla: precios
CREATE TABLE public.precios (
  id_precio integer DEFAULT nextval('precios_id_precio_seq'::regclass) NOT NULL,
  id_producto integer NOT NULL,
  costo_unitario numeric(12,2) DEFAULT 0.00 NOT NULL,
  margen_publico numeric(5,2) DEFAULT 0.00 NOT NULL,
  precio_publico numeric(12,2) DEFAULT 0.00 NOT NULL,
  margen_reventa numeric(5,2) DEFAULT 0.00 NOT NULL,
  precio_reventa numeric(12,2) DEFAULT 0.00 NOT NULL,
  fecha_actualizacion timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
  CONSTRAINT precios_id_producto_key UNIQUE (id_producto),
  CONSTRAINT precios_pkey PRIMARY KEY (id_precio),
  CONSTRAINT precios_id_producto_fkey FOREIGN KEY (id_producto) REFERENCES productos(id_producto) ON DELETE CASCADE
);
ALTER TABLE public.precios ENABLE ROW LEVEL SECURITY;

-- tabla: productos
CREATE TABLE public.productos (
  id_producto integer DEFAULT nextval('productos_id_producto_seq'::regclass) NOT NULL,
  codigo_interno character varying(50) NOT NULL,
  nombre character varying(200) NOT NULL,
  categoria character varying(50) NOT NULL,
  tiene_iva boolean DEFAULT true NOT NULL,
  es_fraccion boolean DEFAULT false NOT NULL,
  tipo_fraccion character varying(20) DEFAULT NULL::character varying,
  stock_actual numeric(10,2) DEFAULT 0.00 NOT NULL,
  stock_minimo numeric(10,2) DEFAULT 0.00 NOT NULL,
  estado character varying(20) DEFAULT 'ACTIVO'::character varying NOT NULL,
  fecha_alta timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
  fecha_actualizacion timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
  marca character varying,
  descripcion text,
  imagen_url text,
  visible_web boolean DEFAULT false NOT NULL,
  usuario_actualizacion character varying(150),
  precio_referencia boolean DEFAULT false NOT NULL,
  imagen_url_opcion text,
  imagen_intentada_at timestamp with time zone,
  fuente_url text,
  imagen_intentos smallint DEFAULT 0 NOT NULL,
  stock_confirmado_at timestamp with time zone,
  id_producto_padre integer,
  cantidad_fraccion numeric,
  percepcion_pct numeric(5,2) DEFAULT 0 NOT NULL,
  retencion_pct numeric(5,2) DEFAULT 0 NOT NULL,
  descuento_pct numeric(5,2) DEFAULT 0 NOT NULL,
  CONSTRAINT productos_codigo_interno_key UNIQUE (codigo_interno),
  CONSTRAINT productos_pkey PRIMARY KEY (id_producto),
  CONSTRAINT productos_id_producto_padre_fkey FOREIGN KEY (id_producto_padre) REFERENCES productos(id_producto)
);
ALTER TABLE public.productos ENABLE ROW LEVEL SECURITY;

-- tabla: propuestas_compra
CREATE TABLE public.propuestas_compra (
  id_propuesta integer GENERATED ALWAYS AS IDENTITY NOT NULL,
  id_producto integer,
  cantidad_sugerida numeric(12,3) NOT NULL,
  motivo text,
  estado character varying DEFAULT 'PENDIENTE'::character varying NOT NULL,
  creado_por uuid DEFAULT auth.uid(),
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  nombre_nuevo text,
  categoria_nueva text,
  proveedores_evaluar text,
  costos_referencia text,
  buscar_proveedor boolean DEFAULT false NOT NULL,
  CONSTRAINT propuestas_compra_pkey PRIMARY KEY (id_propuesta),
  CONSTRAINT propuestas_compra_id_producto_fkey FOREIGN KEY (id_producto) REFERENCES productos(id_producto),
  CONSTRAINT propuesta_producto_o_nombre CHECK (((id_producto IS NOT NULL) OR (NULLIF(TRIM(BOTH FROM nombre_nuevo), ''::text) IS NOT NULL))),
  CONSTRAINT propuestas_compra_cantidad_sugerida_check CHECK ((cantidad_sugerida > (0)::numeric)),
  CONSTRAINT propuestas_compra_estado_check CHECK (((estado)::text = ANY ((ARRAY['PENDIENTE'::character varying, 'APROBADA'::character varying, 'DESCARTADA'::character varying])::text[])))
);
ALTER TABLE public.propuestas_compra ENABLE ROW LEVEL SECURITY;

-- tabla: propuestas_mapeo
CREATE TABLE public.propuestas_mapeo (
  id_propuesta bigint DEFAULT nextval('propuestas_mapeo_id_propuesta_seq'::regclass) NOT NULL,
  id_item integer NOT NULL,
  id_producto_propuesto integer NOT NULL,
  ratio_similitud numeric(4,3),
  estado character varying(20) DEFAULT 'pendiente'::character varying,
  usuario_confirmacion character varying(100),
  fecha_confirmacion timestamp with time zone,
  created_at timestamp with time zone DEFAULT now(),
  CONSTRAINT propuestas_mapeo_pkey PRIMARY KEY (id_propuesta)
);
ALTER TABLE public.propuestas_mapeo ENABLE ROW LEVEL SECURITY;

-- tabla: proveedores
CREATE TABLE public.proveedores (
  id_proveedor integer DEFAULT nextval('proveedores_id_proveedor_seq'::regclass) NOT NULL,
  razon_social character varying(200) NOT NULL,
  cuit character varying(15),
  condicion_iva character varying(30) DEFAULT 'RESPONSABLE_INSCRIPTO'::character varying NOT NULL,
  telefono character varying(30),
  email character varying(150),
  direccion character varying(200),
  estado character varying(20) DEFAULT 'ACTIVO'::character varying NOT NULL,
  fecha_creacion timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
  documento_cta_cte text DEFAULT 'FACTURA'::text NOT NULL,
  CONSTRAINT proveedores_cuit_key UNIQUE (cuit),
  CONSTRAINT proveedores_pkey PRIMARY KEY (id_proveedor),
  CONSTRAINT chk_doc_cta_cte CHECK ((documento_cta_cte = ANY (ARRAY['FACTURA'::text, 'REMITO'::text])))
);
ALTER TABLE public.proveedores ENABLE ROW LEVEL SECURITY;

-- tabla: push_suscripciones
CREATE TABLE public.push_suscripciones (
  endpoint text NOT NULL,
  p256dh text NOT NULL,
  auth text NOT NULL,
  creado_en timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT push_suscripciones_pkey PRIMARY KEY (endpoint)
);
ALTER TABLE public.push_suscripciones ENABLE ROW LEVEL SECURITY;

-- tabla: tmp_ocr
CREATE TABLE public.tmp_ocr (
  id text,
  clase text,
  numero text,
  monto numeric,
  fecha text
);
ALTER TABLE public.tmp_ocr ENABLE ROW LEVEL SECURITY;

-- tabla: usuarios_autorizados
CREATE TABLE public.usuarios_autorizados (
  id_usuario integer DEFAULT nextval('usuarios_autorizados_id_usuario_seq'::regclass) NOT NULL,
  email character varying(150) NOT NULL,
  nombre character varying(100) NOT NULL,
  rol character varying(20) DEFAULT 'ADMIN'::character varying NOT NULL,
  estado character varying(20) DEFAULT 'ACTIVO'::character varying NOT NULL,
  fecha_creacion timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
  ultimo_ingreso timestamp without time zone,
  CONSTRAINT usuarios_autorizados_email_key UNIQUE (email),
  CONSTRAINT usuarios_autorizados_pkey PRIMARY KEY (id_usuario)
);
ALTER TABLE public.usuarios_autorizados ENABLE ROW LEVEL SECURITY;

-- tabla: ventas
CREATE TABLE public.ventas (
  id_venta integer DEFAULT nextval('ventas_id_venta_seq'::regclass) NOT NULL,
  operacion_id character varying(64) NOT NULL,
  id_cliente integer,
  fecha_venta timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
  subtotal numeric(14,2) DEFAULT 0.00 NOT NULL,
  descuento_global numeric(14,2) DEFAULT 0.00 NOT NULL, -- monto en pesos (crear_pedido); era (5,2) y desbordaba con descuentos > 999,99
  total numeric(14,2) DEFAULT 0.00 NOT NULL,
  estado character varying(20) DEFAULT 'CONFIRMADA'::character varying NOT NULL,
  motivo_anulacion text,
  usuario_responsable character varying(150) NOT NULL,
  fecha_registro timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
  canal character varying DEFAULT 'MOSTRADOR'::character varying NOT NULL,
  id_medio_pedido integer,
  nota_pedido text,
  mp_payment_id text,
  costo_envio numeric(12,2) DEFAULT 0 NOT NULL,
  envio_cobrado boolean DEFAULT false NOT NULL,
  envio_medio text,
  CONSTRAINT ventas_operacion_id_key UNIQUE (operacion_id),
  CONSTRAINT ventas_pkey PRIMARY KEY (id_venta),
  CONSTRAINT ventas_id_cliente_fkey FOREIGN KEY (id_cliente) REFERENCES clientes(id_cliente),
  CONSTRAINT ventas_id_medio_pedido_fkey FOREIGN KEY (id_medio_pedido) REFERENCES medios_pago(id_medio),
  CONSTRAINT ventas_costo_envio_check CHECK ((costo_envio >= (0)::numeric))
);
ALTER TABLE public.ventas ENABLE ROW LEVEL SECURITY;

-- indice: ajustes_stock
CREATE INDEX idx_ajustes_fecha ON public.ajustes_stock USING btree (fecha_registro DESC);

-- indice: ajustes_stock
CREATE INDEX idx_ajustes_producto ON public.ajustes_stock USING btree (id_producto);

-- indice: alertas_stock
CREATE INDEX idx_alertas_activa ON public.alertas_stock USING btree (activa);

-- indice: alias_producto_proveedor
CREATE INDEX idx_alias_producto ON public.alias_producto_proveedor USING btree (id_producto);

-- indice: archivos_procesados
CREATE INDEX idx_archivos_procesados_numero ON public.archivos_procesados USING btree (numero_comprobante);

-- indice: auditoria
CREATE INDEX idx_auditoria_modulo ON public.auditoria USING btree (modulo, fecha_registro DESC);

-- indice: clientes
CREATE INDEX clientes_user_id_idx ON public.clientes USING btree (user_id);

-- indice: comprobantes_compra
CREATE INDEX idx_comprobantes_proveedor ON public.comprobantes_compra USING btree (id_proveedor);

-- indice: configuraciones_mapeo
CREATE INDEX idx_mapeos_proveedor ON public.configuraciones_mapeo USING btree (id_proveedor);

-- indice: historial_costos_producto
CREATE INDEX idx_historial_fecha ON public.historial_costos_producto USING btree (fecha_documento DESC);

-- indice: historial_costos_producto
CREATE INDEX idx_historial_producto_proveedor ON public.historial_costos_producto USING btree (id_producto, id_proveedor, fecha_documento DESC);

-- indice: items_compra
CREATE INDEX idx_items_archivo_url ON public.items_compra USING btree (archivo_pdf_url) WHERE (archivo_pdf_url IS NOT NULL);

-- indice: items_compra
CREATE INDEX idx_items_comprobante ON public.items_compra USING btree (id_comprobante);

-- indice: items_venta
CREATE INDEX idx_items_venta_prod ON public.items_venta USING btree (id_producto);

-- indice: movimientos_cuenta_proveedor
CREATE INDEX idx_mov_cc_fecha ON public.movimientos_cuenta_proveedor USING btree (fecha_operacion DESC);

-- indice: movimientos_cuenta_proveedor
CREATE INDEX idx_mov_cc_proveedor ON public.movimientos_cuenta_proveedor USING btree (id_proveedor);

-- indice: movimientos_cuenta_proveedor
CREATE INDEX idx_movimientos_credito ON public.movimientos_cuenta_proveedor USING btree (id_proveedor, es_credito);

-- indice: movimientos_stock
CREATE INDEX idx_movimientos_producto ON public.movimientos_stock USING btree (id_producto);

-- indice: ofertas
CREATE INDEX ofertas_id_producto_idx ON public.ofertas USING btree (id_producto);

-- indice: pagos
CREATE INDEX idx_pagos_venta ON public.pagos USING btree (id_venta);

-- indice: pagos_proveedor
CREATE INDEX idx_pagos_prov ON public.pagos_proveedor USING btree (id_proveedor);

-- indice: productos
CREATE INDEX idx_productos_categoria ON public.productos USING btree (categoria);

-- indice: productos
CREATE INDEX idx_productos_estado ON public.productos USING btree (estado);

-- indice: propuestas_compra
CREATE INDEX propuestas_compra_id_producto_idx ON public.propuestas_compra USING btree (id_producto);

-- indice: ventas
CREATE INDEX idx_ventas_cliente ON public.ventas USING btree (id_cliente);

-- indice: ventas
CREATE INDEX idx_ventas_fecha ON public.ventas USING btree (fecha_venta DESC);

-- indice: ventas
CREATE INDEX ventas_id_medio_pedido_idx ON public.ventas USING btree (id_medio_pedido);

-- indice: ventas
CREATE UNIQUE INDEX ventas_mp_payment_id_uq ON public.ventas USING btree (mp_payment_id) WHERE (mp_payment_id IS NOT NULL);

-- funcion: aplicar_costos_comprobantes
CREATE OR REPLACE FUNCTION public.aplicar_costos_comprobantes(p_productos integer[])
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare r record; v_user text; v_n int := 0; v_ant numeric;
begin
  if not (public.es_admin() or public.tiene_permiso('productos.costos')) then raise exception 'No autorizado'; end if;
  select coalesce(nombre, auth.uid()::text) into v_user from perfiles where id = auth.uid();
  for r in select * from v_costos_comprobante where id_producto = any(p_productos) loop
    select costo_unitario into v_ant from precios where id_producto = r.id_producto;
    if not found then
      insert into precios (id_producto, costo_unitario) values (r.id_producto, r.costo_comprobante);
      v_ant := 0;
    elsif v_ant is distinct from r.costo_comprobante then
      update precios set costo_unitario = r.costo_comprobante, fecha_actualizacion = now() where id_producto = r.id_producto;
    else
      continue;
    end if;
    insert into historial_costos (id_producto, costo_anterior, costo_nuevo, origen_cambio, usuario_responsable)
    values (r.id_producto, coalesce(v_ant,0), r.costo_comprobante, 'COMPRA '||r.numero_comprobante, v_user);
    v_n := v_n + 1;
  end loop;
  return v_n;
end $function$
;

-- funcion: signo_cta_cte_comprobante (20261124_signo_cta_cte_por_tipo.sql)
CREATE OR REPLACE FUNCTION public.signo_cta_cte_comprobante(p_id_proveedor integer, p_tipo text)
 RETURNS smallint
 LANGUAGE sql
AS $function$ select 0::smallint $function$;

-- funcion: aplicar_cta_cte
CREATE OR REPLACE FUNCTION public.aplicar_cta_cte(p_simular boolean DEFAULT true, p_id_comprobante integer DEFAULT NULL::integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare r record; v_saldo numeric; v_prov int := -1; v_user text; v_nc boolean; v_ya boolean;
  v_res jsonb := '[]'::jsonb; v_n int := 0; v_total numeric := 0; v_marcados int := 0;
begin
  if not public.es_admin() then raise exception 'No autorizado'; end if;
  select coalesce(nombre, auth.uid()::text) into v_user from perfiles where id = auth.uid();
  for r in
    select c.* from comprobantes_compra c
    where c.estado = 'APROBADO' and coalesce(c.imputa_cta_cte,false) and c.cta_cte_aplicada_at is null and c.id_proveedor <> 3
    order by c.id_proveedor, c.fecha_comprobante, c.id_comprobante
  loop
    if r.id_proveedor <> v_prov then
      v_prov := r.id_proveedor;
      select coalesce((select saldo_deuda from cuentas_proveedor where id_proveedor = v_prov),
                      (select saldo_resultante from movimientos_cuenta_proveedor where id_proveedor = v_prov order by id_movimiento_cc desc limit 1), 0) into v_saldo;
      if not p_simular and not exists (select 1 from cuentas_proveedor where id_proveedor = v_prov) then
        insert into cuentas_proveedor (id_proveedor, saldo_deuda) values (v_prov, v_saldo);
      end if;
    end if;
    v_ya := exists (select 1 from movimientos_cuenta_proveedor m where m.id_proveedor = r.id_proveedor and m.referencia_id = r.numero_comprobante);
    v_nc := r.tipo_comprobante ilike 'NOTA_CREDITO%';
    if v_ya then
      v_marcados := v_marcados + 1;
      if not p_simular then update comprobantes_compra set cta_cte_aplicada_at = now() where id_comprobante = r.id_comprobante; end if;
      continue;
    end if;
    v_saldo := v_saldo + case when v_nc then -r.total_comprobante else r.total_comprobante end;
    v_n := v_n + 1;
    v_total := v_total + case when v_nc then -r.total_comprobante else r.total_comprobante end;
    if not p_simular then
      insert into movimientos_cuenta_proveedor (id_proveedor, tipo, concepto, referencia_id, importe, saldo_resultante, usuario_responsable, fecha_operacion)
      values (r.id_proveedor, case when v_nc then 'CREDITO' else 'DEBITO' end,
              case when v_nc then 'Nota de crédito ' else 'Comprobante ' end || r.numero_comprobante,
              r.numero_comprobante, r.total_comprobante, v_saldo, v_user, r.fecha_comprobante);
      update cuentas_proveedor set saldo_deuda = v_saldo, fecha_actualizacion = now() where id_proveedor = r.id_proveedor;
      update comprobantes_compra set cta_cte_aplicada_at = now() where id_comprobante = r.id_comprobante;
    end if;
  end loop;
  if not p_simular then
    insert into auditoria (modulo, accion, descripcion, usuario_responsable)
    values ('PROVEEDORES', 'APLICAR_CTA_CTE', v_n||' comprobantes aplicados, neto $'||v_total, v_user);
  end if;
  return jsonb_build_object('simulacion', p_simular, 'comprobantes', v_n, 'ya_estaban', v_marcados, 'deuda_neta', v_total);
end $function$
;

-- funcion: calc_imputa_cta_cte
CREATE OR REPLACE FUNCTION public.calc_imputa_cta_cte()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$ declare r text; v boolean; begin select documento_cta_cte into r from proveedores where id_proveedor = new.id_proveedor; if new.tipo_comprobante like 'NOTA%' then v := true; elsif coalesce(r,'FACTURA') = 'REMITO' then v := (new.tipo_comprobante = 'REMITO'); else v := (new.tipo_comprobante <> 'REMITO'); end if; new.imputa_cta_cte := v; if new.tipo_comprobante like 'NOTA%' then new.imputa_stock := false; else new.imputa_stock := v; end if; return new; end $function$
;

-- funcion: cambiar_estado_pedido
CREATE OR REPLACE FUNCTION public.cambiar_estado_pedido(p_id_venta integer, p_estado text, p_motivo text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v record; it record; v_user text; v_nuevo numeric;
begin
  if not public.tiene_permiso('pedidos') then raise exception 'No autorizado'; end if;
  select * into v from public.ventas where id_venta = p_id_venta and canal = 'WEB' for update;
  if not found then raise exception 'Pedido inexistente'; end if;
  select coalesce(nombre, auth.uid()::text) into v_user from public.perfiles where id = auth.uid();

  if p_estado = 'PAGADA' and v.estado = 'PENDIENTE' then
    if v.id_medio_pedido is not null then
      insert into public.pagos (id_venta, id_medio, monto) values (v.id_venta, v.id_medio_pedido, v.total);
    end if;
    update public.ventas set estado = 'PAGADA' where id_venta = v.id_venta;
  elsif p_estado = 'ENTREGADA' and v.estado in ('PENDIENTE','PAGADA') then
    update public.ventas set estado = 'ENTREGADA' where id_venta = v.id_venta;
  elsif p_estado = 'ANULADA' and v.estado in ('PENDIENTE','PAGADA') then
    for it in select id_producto, cantidad from public.items_venta where id_venta = v.id_venta loop
      update public.productos set stock_actual = stock_actual + it.cantidad, fecha_actualizacion = now()
        where id_producto = it.id_producto returning stock_actual into v_nuevo;
      insert into public.movimientos_stock (id_producto, tipo_movimiento, cantidad, stock_resultante, origen, referencia_id, usuario_responsable)
      values (it.id_producto, 'ENTRADA', it.cantidad, v_nuevo, 'ANULACION_PEDIDO', v.id_venta::text, v_user);
    end loop;
    update public.ventas set estado = 'ANULADA', motivo_anulacion = nullif(trim(p_motivo),'') where id_venta = v.id_venta;
  else
    raise exception 'No se puede pasar de % a %', v.estado, p_estado;
  end if;
end $function$
;

-- funcion: cargar_comprobante_compra
CREATE OR REPLACE FUNCTION public.cargar_comprobante_compra(p jsonb)
 RETURNS integer
 LANGUAGE plpgsql
AS $function$
declare
  v_comp integer;
  v_item jsonb;
  v_prod integer;
  v_costo_ant numeric;
  v_saldo numeric;
  v_sum numeric := 0;
  v_prov integer := (p->>'id_proveedor')::integer;
  v_num text := p->>'numero';
  v_tipo text := coalesce(p->>'tipo_comprobante', 'FACTURA');
  v_usuario text := coalesce(p->>'usuario', 'Ly');
  v_fecha date := (p->>'fecha')::date;
  v_total numeric := (p->>'total')::numeric;
  v_subtotal numeric := (p->>'subtotal')::numeric;
  v_iva numeric := coalesce((p->>'iva')::numeric, 0);
  v_perc numeric := coalesce((p->>'percepciones')::numeric, 0);
  v_precio numeric;
  v_tol numeric := greatest(1, v_total * 0.001);
begin
  if exists (select 1 from comprobantes_compra where id_proveedor = v_prov and tipo_comprobante = v_tipo and numero_comprobante = v_num) then
    raise exception 'DUPLICADO: el comprobante % ya fue cargado', v_num;
  end if;
  if abs(v_subtotal + v_iva + v_perc - v_total) > v_tol then
    raise exception 'TOTAL NO CUADRA: subtotal+iva+percepciones=% vs total=%', v_subtotal + v_iva + v_perc, v_total;
  end if;
  for v_item in select * from jsonb_array_elements(p->'items') loop
    if (v_item->>'id_producto') is null then
      raise exception 'ITEM SIN PRODUCTO: %', v_item->>'descripcion_original';
    end if;
    v_sum := v_sum + (v_item->>'importe_total')::numeric;
  end loop;
  if abs(v_sum - v_subtotal) > v_tol then
    raise exception 'ITEMS NO SUMAN EL SUBTOTAL: items=% subtotal=%', v_sum, v_subtotal;
  end if;

  insert into comprobantes_compra (id_proveedor, tipo_comprobante, numero_comprobante, fecha_comprobante, subtotal, total_iva, total_percepciones, total_comprobante, estado, usuario_responsable)
  values (v_prov, v_tipo, v_num, v_fecha, v_subtotal, v_iva, v_perc, v_total, 'CARGADO', v_usuario)
  returning id_comprobante into v_comp;

  for v_item in select * from jsonb_array_elements(p->'items') loop
    v_prod := (v_item->>'id_producto')::integer;
    v_precio := (v_item->>'precio_unitario')::numeric;

    insert into items_compra (id_comprobante, id_producto, codigo_proveedor, descripcion_original, cantidad, precio_unitario, descuento_pct, importe_total, estado_coincidencia)
    values (v_comp, v_prod, v_item->>'codigo_proveedor', v_item->>'descripcion_original', (v_item->>'cantidad')::numeric, v_precio, coalesce((v_item->>'descuento_pct')::numeric, 0), (v_item->>'importe_total')::numeric, 'MANUAL');

    update productos set stock_actual = stock_actual + (v_item->>'cantidad')::numeric, fecha_actualizacion = now(), usuario_actualizacion = v_usuario
    where id_producto = v_prod;

    select costo_unitario into v_costo_ant from precios where id_producto = v_prod;
    if not found then
      insert into precios (id_producto, costo_unitario, fecha_actualizacion) values (v_prod, v_precio, now());
      v_costo_ant := 0;
    else
      update precios set costo_unitario = v_precio, fecha_actualizacion = now() where id_producto = v_prod;
    end if;
    if v_costo_ant <> v_precio then
      insert into historial_costos (id_producto, costo_anterior, costo_nuevo, origen_cambio, usuario_responsable)
      values (v_prod, v_costo_ant, v_precio, 'COMPRA ' || v_num, v_usuario);
    end if;

    insert into alias_producto_proveedor (id_proveedor, descripcion_original, id_producto, usuario_responsable)
    values (v_prov, v_item->>'descripcion_original', v_prod, v_usuario)
    on conflict (id_proveedor, descripcion_original) do nothing;
  end loop;

  select coalesce((select saldo_resultante from movimientos_cuenta_proveedor where id_proveedor = v_prov order by fecha_registro desc, id_movimiento_cc desc limit 1), 0) into v_saldo;
  insert into movimientos_cuenta_proveedor (id_proveedor, tipo, concepto, referencia_id, importe, saldo_resultante, usuario_responsable, fecha_operacion, fecha_registro)
  values (v_prov, 'DEBITO', 'Factura ' || v_num, v_num, v_total, v_saldo + v_total, v_usuario, v_fecha, now());

  insert into archivos_procesados (id_archivo_drive, nombre, tipo_documento, numero_comprobante, fecha_documento, estado, id_proveedor, id_comprobante)
  values (p->>'archivo_drive_id', p->>'archivo_nombre', 'factura', v_num, v_fecha, 'procesado', v_prov, v_comp)
  on conflict (id_archivo_drive) do update set estado = 'procesado', id_comprobante = excluded.id_comprobante, id_proveedor = excluded.id_proveedor, numero_comprobante = excluded.numero_comprobante;

  return v_comp;
end;
$function$
;

-- funcion: cargar_comprobante_json
CREATE OR REPLACE FUNCTION public.cargar_comprobante_json(p_file text, p_nombre text, x jsonb, p_usuario text DEFAULT 'carga-claude'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_prev text; v_tipo_doc text; v_num text; v_fecha date; v_cuit text; v_rs text;
  v_prov bigint; v_tipo text; v_dup bigint; v_comp bigint; v_sub numeric; v_suma numeric; v_cuadra boolean;
  v_items int := 0; v_sin int := 0; it jsonb; v_idprod bigint; m text[];
begin
  select estado into v_prev from archivos_procesados where id_archivo_drive = p_file;
  if v_prev is not null and v_prev not in ('pendiente','revision') then
    return jsonb_build_object('estado','ya_registrado','detalle',v_prev);
  end if;

  v_tipo_doc := coalesce(x->>'tipo_documento','otro');
  if v_tipo_doc not in ('factura','pago','remito','no_valido','otro') then v_tipo_doc := 'otro'; end if;
  m := regexp_match(coalesce(x->>'numero',''), '(\d{1,5})\D+(\d{1,8})');
  v_num := case when m is null then nullif(x->>'numero','') else lpad(m[1],4,'0')||'-'||lpad(m[2],8,'0') end;
  v_fecha := case when coalesce(x->>'fecha','') ~ '^\d{4}-\d{2}-\d{2}$' then (x->>'fecha')::date end;
  v_cuit := regexp_replace(coalesce(x#>>'{proveedor,cuit}',''), '\D', '', 'g');
  v_rs := nullif(x#>>'{proveedor,razon_social}','');

  if v_tipo_doc <> 'factura' or v_num is null or v_fecha is null or (v_rs is null and v_cuit = '') then
    insert into archivos_procesados(id_archivo_drive,nombre,tipo_documento,numero_comprobante,fecha_documento,estado)
    values (p_file,p_nombre,v_tipo_doc,v_num,v_fecha,'revision')
    on conflict (id_archivo_drive) do update set nombre=excluded.nombre,tipo_documento=excluded.tipo_documento,
      numero_comprobante=excluded.numero_comprobante,fecha_documento=excluded.fecha_documento,estado='revision';
    return jsonb_build_object('estado','revision');
  end if;

  if v_cuit <> '' then
    select id_proveedor into v_prov from proveedores where regexp_replace(coalesce(cuit,''),'\D','','g') = v_cuit limit 1;
  end if;
  if v_prov is null and v_rs is not null then
    select id_proveedor into v_prov from proveedores where razon_social ilike v_rs limit 1;
  end if;
  if v_prov is null then
    insert into proveedores(razon_social,cuit,estado)
    values (coalesce(v_rs,'CUIT '||v_cuit),
            case when length(v_cuit)=11 then substr(v_cuit,1,2)||'-'||substr(v_cuit,3,8)||'-'||substr(v_cuit,11) end,'ACTIVO')
    returning id_proveedor into v_prov;
  end if;

  v_tipo := upper(coalesce(x->>'tipo_comprobante','OTRO'));
  select id_comprobante into v_dup from comprobantes_compra
   where id_proveedor=v_prov and tipo_comprobante=v_tipo and numero_comprobante=v_num limit 1;
  if v_dup is not null then
    insert into archivos_procesados(id_archivo_drive,nombre,tipo_documento,numero_comprobante,fecha_documento,estado,id_proveedor,id_comprobante)
    values (p_file,p_nombre,v_tipo_doc,v_num,v_fecha,'revision',v_prov,v_dup)
    on conflict (id_archivo_drive) do update set estado='revision',id_proveedor=v_prov,id_comprobante=v_dup;
    return jsonb_build_object('estado','duplicado','id_comprobante',v_dup);
  end if;

  v_sub := nullif(x->>'subtotal','')::numeric;
  insert into comprobantes_compra(id_proveedor,tipo_comprobante,numero_comprobante,fecha_comprobante,subtotal,total_iva,
    total_percepciones,total_comprobante,estado,usuario_responsable)
  values (v_prov,v_tipo,v_num,v_fecha,v_sub,nullif(x->>'iva','')::numeric,nullif(x->>'percepciones','')::numeric,
    nullif(x->>'total','')::numeric,'CARGADO',p_usuario)
  returning id_comprobante into v_comp;

  for it in select * from jsonb_array_elements(coalesce(x->'items','[]'::jsonb)) loop
    continue when coalesce(it->>'descripcion','') = '';
    v_idprod := null;
    select id_producto into v_idprod from alias_producto_proveedor
     where id_proveedor=v_prov and lower(regexp_replace(trim(descripcion_original),'\s+',' ','g')) = lower(regexp_replace(trim(it->>'descripcion'),'\s+',' ','g')) limit 1;
    insert into items_compra(id_comprobante,id_producto,codigo_proveedor,descripcion_original,cantidad,precio_unitario,
      descuento_pct,importe_total,estado_coincidencia)
    values (v_comp,v_idprod,nullif(it->>'codigo',''),it->>'descripcion',coalesce(nullif(it->>'cantidad','')::numeric,0),
      coalesce(nullif(it->>'precio_unitario','')::numeric,0),nullif(it->>'descuento_pct','')::numeric,
      coalesce(nullif(it->>'importe','')::numeric,0),case when v_idprod is null then 'SIN_COINCIDENCIA' else 'COINCIDE' end);
    v_items := v_items + 1;
    if v_idprod is null then v_sin := v_sin + 1; end if;
  end loop;

  select coalesce(sum(importe_total),0) into v_suma from items_compra where id_comprobante=v_comp;
  v_cuadra := coalesce(v_sub,0) > 0 and abs(v_suma - v_sub)/v_sub <= 0.03;
  if not v_cuadra then update comprobantes_compra set estado='REVISAR' where id_comprobante=v_comp; end if;

  insert into archivos_procesados(id_archivo_drive,nombre,tipo_documento,numero_comprobante,fecha_documento,estado,id_proveedor,id_comprobante)
  values (p_file,p_nombre,v_tipo_doc,v_num,v_fecha,'procesado',v_prov,v_comp)
  on conflict (id_archivo_drive) do update set nombre=excluded.nombre,tipo_documento=excluded.tipo_documento,
    numero_comprobante=excluded.numero_comprobante,fecha_documento=excluded.fecha_documento,estado='procesado',
    id_proveedor=v_prov,id_comprobante=v_comp;

  return jsonb_build_object('estado','procesado','id_comprobante',v_comp,'id_proveedor',v_prov,'items',v_items,'cuadra',v_cuadra,'sin_coincidencia',v_sin);
end $function$
;

-- funcion: cargar_envio
CREATE OR REPLACE FUNCTION public.cargar_envio(p_id_venta integer, p_costo numeric)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
begin
  if p_costo is null or p_costo < 0 then
    raise exception 'El costo de envío no es válido';
  end if;
  update ventas
     set costo_envio = p_costo,
         total = subtotal - coalesce(descuento_global,0) + p_costo
   where id_venta = p_id_venta;
  if not found then
    raise exception 'Venta no encontrada';
  end if;
end $function$
;

-- funcion: cargar_lote_comprobantes
CREATE OR REPLACE FUNCTION public.cargar_lote_comprobantes(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
AS $function$
declare
  el jsonb;
  v_id integer;
  r jsonb := '[]'::jsonb;
begin
  for el in select * from jsonb_array_elements(p) loop
    begin
      v_id := public.cargar_comprobante_compra(el);
      r := r || jsonb_build_object('numero', el->>'numero', 'estado', 'CARGADO', 'id_comprobante', v_id);
    exception when others then
      r := r || jsonb_build_object('numero', el->>'numero', 'estado', 'ERROR', 'detalle', sqlerrm);
    end;
  end loop;
  return r;
end;
$function$
;

-- funcion: confirmar_pago_envio
CREATE OR REPLACE FUNCTION public.confirmar_pago_envio(p_id_venta integer, p_mp_payment_id text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
begin
  update ventas
     set envio_cobrado = true,
         envio_medio = 'mercado_pago',
         mp_payment_id = coalesce(p_mp_payment_id, mp_payment_id)
   where id_venta = p_id_venta;
end $function$
;

-- funcion: confirmar_pago_web
CREATE OR REPLACE FUNCTION public.confirmar_pago_web(p_id_venta integer, p_mp_payment_id text, p_monto numeric)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v record; v_medio integer;
begin
  select * into v from public.ventas where id_venta = p_id_venta and canal = 'WEB' for update;
  if not found then return 'INEXISTENTE'; end if;
  if v.estado = 'PAGADA' or v.estado = 'ENTREGADA' then return 'YA_PAGADO'; end if;
  if v.estado = 'ANULADA' then return 'ANULADO'; end if;
  if p_monto + 0.01 < v.total then return 'MONTO_INSUFICIENTE'; end if;
  select id_medio into v_medio from public.medios_pago where activo and nombre ilike '%mercado%' order by id_medio limit 1;
  insert into public.pagos (id_venta, id_medio, monto) values (v.id_venta, coalesce(v_medio, v.id_medio_pedido), v.total);
  update public.ventas set estado = 'PAGADA', mp_payment_id = p_mp_payment_id where id_venta = v.id_venta;
  return 'OK';
end $function$
;

-- funcion: confirmar_stock_real
CREATE OR REPLACE FUNCTION public.confirmar_stock_real(p_id_producto integer, p_cantidad numeric, p_nota text DEFAULT NULL::text)
 RETURNS numeric
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare prod record; v_user text; v_dif numeric;
begin
  if not public.tiene_permiso('ingreso') then raise exception 'No autorizado'; end if;
  if p_cantidad is null or p_cantidad < 0 then raise exception 'La cantidad contada no puede ser negativa'; end if;
  select * into prod from public.productos where id_producto = p_id_producto for update;
  if not found then raise exception 'Producto inexistente'; end if;
  if not prod.es_fraccion and p_cantidad <> trunc(p_cantidad) then raise exception '% se maneja por unidad entera', prod.nombre; end if;
  select coalesce(nombre, auth.uid()::text) into v_user from public.perfiles where id = auth.uid();
  v_dif := p_cantidad - coalesce(prod.stock_actual,0);
  update public.productos set stock_actual = p_cantidad, stock_confirmado_at = now(), fecha_actualizacion = now() where id_producto = p_id_producto;
  insert into public.movimientos_stock (id_producto, tipo_movimiento, cantidad, stock_resultante, origen, referencia_id, usuario_responsable)
  values (p_id_producto, case when v_dif >= 0 then 'ENTRADA' else 'SALIDA' end, abs(v_dif), p_cantidad, 'CONTEO_REAL', p_nota, v_user);
  insert into public.auditoria (modulo, accion, descripcion, usuario_responsable)
  values ('STOCK', 'CONFIRMAR_STOCK', 'Producto '||p_id_producto||': sistema '||coalesce(prod.stock_actual,0)||' -> real '||p_cantidad, v_user);
  return p_cantidad;
end $function$
;

-- funcion: crear_pedido
CREATE OR REPLACE FUNCTION public.crear_pedido(p_items jsonb, p_id_medio integer, p_nota text DEFAULT NULL::text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_uid uuid := auth.uid(); v_cli integer; v_id integer; v_user text; it jsonb; prod record;
  v_cant numeric; v_precio numeric; v_imp numeric; v_total numeric := 0; v_nuevo numeric;
begin
  if v_uid is null then raise exception 'Tenés que iniciar sesión para hacer un pedido'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'El carrito está vacío'; end if;
  if not exists (select 1 from public.medios_pago where id_medio = p_id_medio and activo) then raise exception 'Elegí un medio de pago válido'; end if;

  select coalesce(p.nombre, u.email) into v_user from auth.users u left join public.perfiles p on p.id = u.id where u.id = v_uid;
  select id_cliente into v_cli from public.clientes where user_id = v_uid;
  if v_cli is null then
    insert into public.clientes (nombre, email, user_id)
    select coalesce(p.nombre, u.email), u.email, u.id from auth.users u left join public.perfiles p on p.id = u.id where u.id = v_uid
    returning id_cliente into v_cli;
  end if;

  insert into public.ventas (operacion_id, id_cliente, usuario_responsable, canal, estado, id_medio_pedido, nota_pedido)
  values ('W-' || to_char(now() at time zone 'America/Argentina/Buenos_Aires','YYMMDDHH24MISS') || '-' || substr(gen_random_uuid()::text,1,4),
          v_cli, v_user, 'WEB', 'PENDIENTE', p_id_medio, nullif(trim(p_nota),''))
  returning id_venta into v_id;

  for it in select * from jsonb_array_elements(p_items) loop
    v_cant := (it->>'cantidad')::numeric;
    select * into prod from public.productos where id_producto = (it->>'id_producto')::integer and estado = 'ACTIVO' and visible_web for update;
    if not found then raise exception 'Un producto del carrito ya no está disponible'; end if;
    if v_cant is null or v_cant <= 0 then raise exception 'Cantidad inválida en %', prod.nombre; end if;
    if not prod.es_fraccion and v_cant <> trunc(v_cant) then raise exception '% se vende por unidad entera', prod.nombre; end if;

    -- OVERSELLING LOGIC:
    -- Check if overselling is disabled in configuration.
    -- If disabled and stock is insufficient, throw error.
    declare
      v_allow_overselling boolean;
    begin
      select coalesce(valor::boolean, true) into v_allow_overselling from public.configuracion where clave = 'allow_overselling';
      if not v_allow_overselling and prod.stock_actual < v_cant then
        raise exception 'Stock insuficiente para % (Disponible: %)', prod.nombre, prod.stock_actual;
      end if;
    end;

    select coalesce(
      (select o.precio_oferta from public.ofertas o where o.id_producto = prod.id_producto and o.activa and o.desde <= now() and (o.hasta is null or o.hasta > now()) order by o.desde desc limit 1),
      (select pr.precio_publico from public.precios pr where pr.id_producto = prod.id_producto)) into v_precio;
    if v_precio is null then raise exception '% no tiene precio', prod.nombre; end if;
    v_imp := round(v_cant * v_precio, 2);
    insert into public.items_venta (id_venta, id_producto, cantidad, precio_unitario, importe_total) values (v_id, prod.id_producto, v_cant, v_precio, v_imp);
    v_nuevo := prod.stock_actual - v_cant;
    update public.productos set stock_actual = v_nuevo, fecha_actualizacion = now() where id_producto = prod.id_producto;
    insert into public.movimientos_stock (id_producto, tipo_movimiento, cantidad, stock_resultante, origen, referencia_id, usuario_responsable)
    values (prod.id_producto, 'SALIDA', v_cant, v_nuevo, 'PEDIDO_WEB', v_id::text, v_user);
    v_total := v_total + v_imp;
  end loop;
  update public.ventas set subtotal = v_total, total = v_total where id_venta = v_id;
  return v_id;
end $function$
;

-- funcion: crear_venta
CREATE OR REPLACE FUNCTION public.crear_venta(p_id_cliente integer, p_items jsonb, p_pagos jsonb DEFAULT '[]'::jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_id integer; v_user text; it jsonb; pg jsonb; prod record;
  v_cant numeric; v_precio numeric; v_imp numeric; v_total numeric := 0; v_pagado numeric := 0; v_nuevo numeric;
begin
  if not public.tiene_permiso('ventas') then raise exception 'No autorizado'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'La venta no tiene productos';
  end if;
  select coalesce(nombre, auth.uid()::text) into v_user from public.perfiles where id = auth.uid();

  insert into public.ventas (operacion_id, id_cliente, usuario_responsable, canal)
  values ('V-' || to_char(now() at time zone 'America/Argentina/Buenos_Aires','YYMMDDHH24MISS') || '-' || substr(gen_random_uuid()::text,1,4),
          p_id_cliente, v_user, 'MOSTRADOR')
  returning id_venta into v_id;

  for it in select * from jsonb_array_elements(p_items) loop
    v_cant := (it->>'cantidad')::numeric;
    select * into prod from public.productos where id_producto = (it->>'id_producto')::integer and estado = 'ACTIVO' for update;
    if not found then raise exception 'Producto inexistente o inactivo'; end if;
    if v_cant is null or v_cant <= 0 then raise exception 'Cantidad inválida en %', prod.nombre; end if;
    if not prod.es_fraccion and v_cant <> trunc(v_cant) then raise exception '% se vende por unidad entera', prod.nombre; end if;

    -- OVERSELLING LOGIC:
    declare
      v_allow_overselling boolean;
    begin
      select coalesce(valor::boolean, true) into v_allow_overselling from public.configuracion where clave = 'allow_overselling';
      if not v_allow_overselling and prod.stock_actual < v_cant then
        raise exception 'Stock insuficiente para % (Disponible: %)', prod.nombre, prod.stock_actual;
      end if;
    end;

    select coalesce(
      (select o.precio_oferta from public.ofertas o where o.id_producto = prod.id_producto and o.activa and o.desde <= now()
         and (o.hasta is null or o.hasta > now()) order by o.desde desc limit 1),
      (select pr.precio_publico from public.precios pr where pr.id_producto = prod.id_producto)) into v_precio;
    if v_precio is null then raise exception '% no tiene precio cargado', prod.nombre; end if;

    v_imp := round(v_cant * v_precio, 2);
    insert into public.items_venta (id_venta, id_producto, cantidad, precio_unitario, importe_total)
    values (v_id, prod.id_producto, v_cant, v_precio, v_imp);

    v_nuevo := prod.stock_actual - v_cant;
    update public.productos set stock_actual = v_nuevo, fecha_actualizacion = now() where id_producto = prod.id_producto;
    insert into public.movimientos_stock (id_producto, tipo_movimiento, cantidad, stock_resultante, origen, referencia_id, usuario_responsable)
    values (prod.id_producto, 'SALIDA', v_cant, v_nuevo, 'VENTA', v_id::text, v_user);
    v_total := v_total + v_imp;
  end loop;

  update public.ventas set subtotal = v_total, total = v_total where id_venta = v_id;

  if p_pagos is not null and jsonb_typeof(p_pagos) = 'array' and jsonb_array_length(p_pagos) > 0 then
    for pg in select * from jsonb_array_elements(p_pagos) loop
      insert into public.pagos (id_venta, id_medio, monto, referencia_externa)
      values (v_id, (pg->>'id_medio')::integer, (pg->>'monto')::numeric, pg->>'referencia');
      v_pagado := v_pagado + (pg->>'monto')::numeric;
    end loop;
    if round(v_pagado,2) <> round(v_total,2) then raise exception 'Los pagos (%) no coinciden con el total (%)', v_pagado, v_total; end if;
  end if;
  return v_id;
end $function$
;

-- funcion: es_admin
CREATE OR REPLACE FUNCTION public.es_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ select coalesce(public.rol_actual() = 'administrador', false) $function$
;

-- funcion: es_staff
CREATE OR REPLACE FUNCTION public.es_staff()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ select coalesce(public.rol_actual() in ('vendedor','administrador'), false) $function$
;

-- funcion: expirar_pedidos_pendientes
CREATE OR REPLACE FUNCTION public.expirar_pedidos_pendientes(p_horas integer DEFAULT 24)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v record; it record; v_nuevo numeric; n integer := 0;
begin
  for v in
    select id_venta from public.ventas
    where canal = 'WEB' and estado = 'PENDIENTE'
      and fecha_venta < now() - make_interval(hours => p_horas)
      and not exists (select 1 from public.pagos p where p.id_venta = ventas.id_venta)
    for update skip locked
  loop
    for it in select id_producto, cantidad from public.items_venta where id_venta = v.id_venta loop
      update public.productos set stock_actual = stock_actual + it.cantidad, fecha_actualizacion = now()
        where id_producto = it.id_producto returning stock_actual into v_nuevo;
      insert into public.movimientos_stock (id_producto, tipo_movimiento, cantidad, stock_resultante, origen, referencia_id, usuario_responsable)
      values (it.id_producto, 'ENTRADA', it.cantidad, v_nuevo, 'EXPIRACION_PEDIDO', v.id_venta::text, 'SISTEMA');
    end loop;
    update public.ventas set estado = 'ANULADA', motivo_anulacion = 'Expirado sin pago (liberación automática)' where id_venta = v.id_venta;
    n := n + 1;
  end loop;
  return n;
end $function$
;

-- funcion: fijar_costo_envio
CREATE OR REPLACE FUNCTION public.fijar_costo_envio(p_id_venta bigint, p_monto numeric)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not public.tiene_permiso('pedidos') then raise exception 'No autorizado'; end if;
  if p_monto is null or p_monto < 0 then raise exception 'Monto inválido'; end if;
  update public.ventas set costo_envio = p_monto where id_venta = p_id_venta;
end $function$
;

-- funcion: fijar_precios
CREATE OR REPLACE FUNCTION public.fijar_precios(p_id_producto integer, p_publico numeric, p_reventa numeric)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not public.tiene_permiso('productos.precios') then raise exception 'Sin permiso para editar precios'; end if;
  if p_publico < 0 or p_reventa < 0 then raise exception 'Precio inválido'; end if;
  update public.precios set precio_publico = p_publico, precio_reventa = p_reventa, fecha_actualizacion = now() where id_producto = p_id_producto;
  if not found then insert into public.precios (id_producto, precio_publico, precio_reventa) values (p_id_producto, p_publico, p_reventa); end if;
end $function$
;

-- funcion: guardar_precio_venta
CREATE OR REPLACE FUNCTION public.guardar_precio_venta(p_id_producto integer, p_precio_publico numeric, p_precio_reventa numeric)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not public.tiene_permiso('productos.precios') then
    raise exception 'Sin permiso para editar precios';
  end if;

  update public.precios
     set precio_publico = p_precio_publico,
         precio_reventa = p_precio_reventa,
         fecha_actualizacion = now()
   where id_producto = p_id_producto;

  if not found then
    insert into public.precios (id_producto, precio_publico, precio_reventa, fecha_actualizacion)
    values (p_id_producto, p_precio_publico, p_precio_reventa, now());
  end if;
end $function$
;

-- funcion: guardia_campos_precios
CREATE OR REPLACE FUNCTION public.guardia_campos_precios()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare cm boolean; pr boolean;
begin
  if auth.uid() is null or public.es_admin() then return new; end if;
  if tg_op = 'INSERT' then
    cm := new.costo_unitario <> 0 or new.margen_publico <> 0 or new.margen_reventa <> 0;
    pr := new.precio_publico <> 0 or new.precio_reventa <> 0;
  else
    cm := (new.costo_unitario, new.margen_publico, new.margen_reventa) is distinct from (old.costo_unitario, old.margen_publico, old.margen_reventa);
    pr := (new.precio_publico, new.precio_reventa) is distinct from (old.precio_publico, old.precio_reventa);
  end if;
  if cm and not public.tiene_permiso('productos.costos') then raise exception 'Sin permiso para editar costos o márgenes'; end if;
  if pr and not public.tiene_permiso('productos.precios') then raise exception 'Sin permiso para editar precios'; end if;
  return new;
end $function$
;

-- funcion: guardia_campos_productos
CREATE OR REPLACE FUNCTION public.guardia_campos_productos()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
begin
  if auth.uid() is null or public.es_admin() then return new; end if;
  if tg_op = 'INSERT' then
    if not public.tiene_permiso('productos.datos') then raise exception 'Sin permiso para crear productos'; end if;
    if new.imagen_url is not null and not public.tiene_permiso('productos.imagen') then raise exception 'Sin permiso para editar la imagen'; end if;
    if new.visible_web and not public.tiene_permiso('productos.publicar') then raise exception 'Sin permiso para publicar productos'; end if;
    if (new.percepcion_pct <> 0 or new.retencion_pct <> 0) and not public.tiene_permiso('productos.costos') then raise exception 'Sin permiso para editar percepción o retención'; end if;
    return new;
  end if;
  if (new.codigo_interno, new.nombre, new.categoria, new.marca, new.descripcion, new.tiene_iva, new.es_fraccion, new.tipo_fraccion)
     is distinct from (old.codigo_interno, old.nombre, old.categoria, old.marca, old.descripcion, old.tiene_iva, old.es_fraccion, old.tipo_fraccion)
     and not public.tiene_permiso('productos.datos') then
    raise exception 'Sin permiso para editar nombre, código, categoría, marca, descripción, IVA o fraccionado';
  end if;
  if (new.percepcion_pct, new.retencion_pct) is distinct from (old.percepcion_pct, old.retencion_pct)
     and not public.tiene_permiso('productos.costos') then
    raise exception 'Sin permiso para editar percepción o retención';
  end if;
  if new.imagen_url is distinct from old.imagen_url and not public.tiene_permiso('productos.imagen') then
    raise exception 'Sin permiso para editar la imagen';
  end if;
  if new.stock_minimo is distinct from old.stock_minimo and not public.tiene_permiso('productos.stock') then
    raise exception 'Sin permiso para editar el stock mínimo';
  end if;
  if (new.visible_web, new.estado) is distinct from (old.visible_web, old.estado) and not public.tiene_permiso('productos.publicar') then
    raise exception 'Sin permiso para publicar, ocultar o activar productos';
  end if;
  return new;
end $function$
;

-- funcion: handle_new_user
CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  INSERT INTO public.perfiles (id, nombre, email, rol)
  VALUES (new.id, new.raw_user_meta_data->>'nombre', new.email, 'cliente');
  RETURN new;
END;
$function$
;

-- funcion: ingresar_mercaderia
CREATE OR REPLACE FUNCTION public.ingresar_mercaderia(p_id_producto integer, p_cantidad numeric, p_nota text DEFAULT NULL::text)
 RETURNS numeric
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare prod record; v_user text; v_nuevo numeric;
begin
  if not public.tiene_permiso('ingreso') then raise exception 'No autorizado'; end if;
  if p_cantidad is null or p_cantidad <= 0 then raise exception 'La cantidad debe ser mayor a cero'; end if;
  select * into prod from public.productos where id_producto = p_id_producto for update;
  if not found then raise exception 'Producto inexistente'; end if;
  if not prod.es_fraccion and p_cantidad <> trunc(p_cantidad) then raise exception '% se maneja por unidad entera', prod.nombre; end if;
  select coalesce(nombre, auth.uid()::text) into v_user from public.perfiles where id = auth.uid();
  if prod.stock_confirmado_at is null then
    insert into public.ingresos_sin_confirmar (id_producto, cantidad, nota, usuario) values (p_id_producto, p_cantidad, p_nota, v_user);
    return prod.stock_actual;
  end if;
  v_nuevo := prod.stock_actual + p_cantidad;
  update public.productos set stock_actual = v_nuevo, fecha_actualizacion = now() where id_producto = p_id_producto;
  insert into public.movimientos_stock (id_producto, tipo_movimiento, cantidad, stock_resultante, origen, referencia_id, usuario_responsable)
  values (p_id_producto, 'ENTRADA', p_cantidad, v_nuevo, 'INGRESO', p_nota, v_user);
  return v_nuevo;
end $function$
;

-- funcion: marcar_envio_cobrado
CREATE OR REPLACE FUNCTION public.marcar_envio_cobrado(p_id_venta integer, p_medio text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
begin
  update ventas
     set envio_cobrado = true,
         envio_medio = p_medio
   where id_venta = p_id_venta
     and costo_envio > 0;
  if not found then
    raise exception 'Venta sin envío cargado';
  end if;
end $function$
;

-- funcion: norm_categoria
CREATE OR REPLACE FUNCTION public.norm_categoria(c text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$ select regexp_replace(upper(translate(coalesce(c,''), 'áéíóúÁÉÍÓÚ', 'aeiouAEIOU')), 'S$', '') $function$
;

-- funcion: obtener_cambios_recientes_costos
CREATE OR REPLACE FUNCTION public.obtener_cambios_recientes_costos(dias_atras integer DEFAULT 30)
 RETURNS TABLE(id_producto bigint, nombre_producto character varying, id_proveedor bigint, razon_social character varying, precio_anterior numeric, precio_actual numeric, fecha_anterior date, fecha_actual date, diferencia numeric, pct_cambio numeric)
 LANGUAGE sql
AS $function$
WITH costos_por_producto AS (
  SELECT 
    h.id_producto,
    h.id_proveedor,
    h.precio_unitario,
    h.fecha_documento,
    ROW_NUMBER() OVER (PARTITION BY h.id_producto, h.id_proveedor ORDER BY h.fecha_documento DESC) as rn
  FROM historial_costos_producto h
  WHERE h.fecha_documento >= CURRENT_DATE - dias_atras::INT
)
SELECT 
  p.id_producto,
  p.nombre::VARCHAR,
  prov.id_proveedor,
  prov.razon_social::VARCHAR,
  CASE WHEN c2.precio_unitario IS NOT NULL THEN c2.precio_unitario ELSE NULL END::NUMERIC,
  c1.precio_unitario::NUMERIC,
  c2.fecha_documento::DATE,
  c1.fecha_documento::DATE,
  (c1.precio_unitario - COALESCE(c2.precio_unitario, c1.precio_unitario))::NUMERIC,
  CASE 
    WHEN c2.precio_unitario IS NOT NULL THEN ((c1.precio_unitario - c2.precio_unitario) / c2.precio_unitario * 100)::NUMERIC
    ELSE 0::NUMERIC
  END::NUMERIC
FROM costos_por_producto c1
LEFT JOIN costos_por_producto c2 
  ON c1.id_producto = c2.id_producto 
  AND c1.id_proveedor = c2.id_proveedor 
  AND c1.rn = 1 AND c2.rn = 2
JOIN productos p ON c1.id_producto = p.id_producto
JOIN proveedores prov ON c1.id_proveedor = prov.id_proveedor
WHERE c1.rn = 1
ORDER BY ABS((c1.precio_unitario - COALESCE(c2.precio_unitario, c1.precio_unitario)) / COALESCE(c2.precio_unitario, c1.precio_unitario)) DESC;
$function$
;

-- funcion: obtener_historial_precios_producto
CREATE OR REPLACE FUNCTION public.obtener_historial_precios_producto(p_id_producto integer, p_limit integer DEFAULT 20)
 RETURNS TABLE(id_historial bigint, id_producto integer, precio_anterior numeric, precio_nuevo numeric, tipo_cambio character varying, porcentaje_cambio numeric, margen_anterior numeric, margen_nuevo numeric, fecha_cambio timestamp with time zone, usuario_responsable character varying, documento_ref character varying, motivo text)
 LANGUAGE plpgsql
 STABLE
AS $function$
BEGIN
  RETURN QUERY
  SELECT 
    h.id_historial,
    h.id_producto,
    h.precio_anterior,
    h.precio_nuevo,
    h.tipo_cambio,
    h.porcentaje_cambio,
    h.margen_anterior,
    h.margen_nuevo,
    h.fecha_cambio,
    h.usuario_responsable,
    h.documento_ref,
    h.motivo
  FROM historial_precios h
  WHERE h.id_producto = p_id_producto
  ORDER BY h.fecha_cambio DESC
  LIMIT p_limit;
END;
$function$
;

-- funcion: obtener_movimientos_proveedor
CREATE OR REPLACE FUNCTION public.obtener_movimientos_proveedor(p_id_proveedor integer, p_limit integer DEFAULT 50, p_offset integer DEFAULT 0)
 RETURNS TABLE(id_movimiento_cc integer, tipo character varying, concepto character varying, referencia_id character varying, importe numeric, saldo_resultante numeric, usuario_responsable character varying, fecha_operacion date, fecha_registro timestamp without time zone)
 LANGUAGE plpgsql
 STABLE
AS $function$
BEGIN
  RETURN QUERY
  SELECT 
    m.id_movimiento_cc,
    m.tipo,
    m.concepto,
    m.referencia_id,
    m.importe,
    m.saldo_resultante,
    m.usuario_responsable,
    m.fecha_operacion,
    m.fecha_registro
  FROM movimientos_cuenta_proveedor m
  WHERE m.id_proveedor = p_id_proveedor
  ORDER BY m.fecha_operacion DESC, m.fecha_registro DESC
  LIMIT p_limit OFFSET p_offset;
END;
$function$
;

-- funcion: obtener_saldo_proveedor
CREATE OR REPLACE FUNCTION public.obtener_saldo_proveedor(p_id_proveedor integer)
 RETURNS TABLE(id_proveedor integer, razon_social character varying, saldo_deuda numeric, limite_credito numeric)
 LANGUAGE plpgsql
 STABLE
AS $function$
BEGIN
  RETURN QUERY
  SELECT 
    p.id_proveedor,
    p.razon_social,
    COALESCE(c.saldo_deuda, 0) AS saldo_deuda,
    COALESCE(c.saldo_deuda, 0) AS limite_credito
  FROM proveedores p
  LEFT JOIN cuentas_proveedor c ON p.id_proveedor = c.id_proveedor
  WHERE p.id_proveedor = p_id_proveedor;
END;
$function$
;

-- funcion: proteger_perfil
CREATE OR REPLACE FUNCTION public.proteger_perfil()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if auth.uid() is not null then
    if (new.rol is distinct from old.rol or new.permisos is distinct from old.permisos) and not public.es_admin() then
      raise exception 'Solo un administrador puede cambiar roles o permisos';
    end if;
    if old.id = auth.uid() and old.rol = 'administrador' and new.rol is distinct from 'administrador' then
      raise exception 'No podés quitarte el rol de administrador a vos mismo';
    end if;
  end if;
  return new;
end $function$
;

-- funcion: registrar_compra
CREATE OR REPLACE FUNCTION public.registrar_compra(p_id_proveedor integer, p_tipo text, p_numero text, p_fecha date, p_items jsonb, p_total_iva numeric DEFAULT 0, p_percepciones numeric DEFAULT 0)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  it jsonb; prod record; pr record; v_user text; v_id integer;
  v_sub numeric := 0; v_total numeric; v_imp numeric; v_cant numeric; v_cost numeric; v_desc numeric;
  v_nuevo numeric; v_pp numeric; v_prev numeric;
begin
  if not public.tiene_permiso('compras') then raise exception 'No autorizado'; end if;
  if not exists (select 1 from proveedores where id_proveedor = p_id_proveedor and estado = 'ACTIVO') then raise exception 'Proveedor inexistente o inactivo'; end if;
  if coalesce(trim(p_tipo),'') = '' or coalesce(trim(p_numero),'') = '' then raise exception 'Faltan tipo o número de comprobante'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'La compra no tiene ítems'; end if;
  if exists (select 1 from comprobantes_compra where id_proveedor = p_id_proveedor and tipo_comprobante = p_tipo and numero_comprobante = p_numero) then
    raise exception 'El comprobante % % ya fue registrado para este proveedor', p_tipo, p_numero; end if;
  select coalesce(nombre, auth.uid()::text) into v_user from perfiles where id = auth.uid();

  for it in select * from jsonb_array_elements(p_items) loop
    v_cant := (it->>'cantidad')::numeric; v_cost := (it->>'precio_unitario')::numeric; v_desc := coalesce((it->>'descuento_pct')::numeric, 0);
    if v_cant is null or v_cant <= 0 then raise exception 'Cantidad inválida'; end if;
    if v_cost is null or v_cost < 0 then raise exception 'Costo inválido'; end if;
    if v_desc < 0 or v_desc > 100 then raise exception 'Descuento inválido'; end if;
    v_sub := v_sub + v_cant * v_cost * (1 - v_desc/100);
  end loop;
  v_total := v_sub + coalesce(p_total_iva,0) + coalesce(p_percepciones,0);

  insert into comprobantes_compra (id_proveedor, tipo_comprobante, numero_comprobante, fecha_comprobante, subtotal, total_iva, total_percepciones, total_comprobante, estado, usuario_responsable)
  values (p_id_proveedor, p_tipo, p_numero, p_fecha, v_sub, coalesce(p_total_iva,0), coalesce(p_percepciones,0), v_total, 'APROBADO', v_user)
  returning id_comprobante into v_id;

  for it in select * from jsonb_array_elements(p_items) loop
    v_cant := (it->>'cantidad')::numeric; v_cost := (it->>'precio_unitario')::numeric; v_desc := coalesce((it->>'descuento_pct')::numeric, 0);
    v_imp := v_cant * v_cost * (1 - v_desc/100);
    select * into prod from productos where id_producto = (it->>'id_producto')::int for update;
    if not found then raise exception 'Producto inexistente'; end if;
    if not prod.es_fraccion and v_cant <> trunc(v_cant) then raise exception '% se maneja por unidad entera', prod.nombre; end if;

    insert into items_compra (id_comprobante, id_producto, descripcion_original, cantidad, precio_unitario, descuento_pct, importe_total, estado_coincidencia)
    values (v_id, prod.id_producto, prod.nombre, v_cant, v_cost, v_desc, v_imp, 'COINCIDE');

    -- costo efectivo por unidad (con descuento)
    v_cost := v_cost * (1 - v_desc/100);
    select * into pr from precios where id_producto = prod.id_producto limit 1;
    if not found then
      insert into precios (id_producto, costo_unitario, fecha_actualizacion) values (prod.id_producto, v_cost, now());
    elsif coalesce(pr.costo_unitario,0) <> v_cost then
      -- Como la planilla Prod: margen sobre el costo con IVA + percepción + retención.
      v_pp := ceil(v_cost * (1 + case when prod.tiene_iva then 0.21 else 0 end + prod.percepcion_pct/100 + prod.retencion_pct/100)
                   * (1 + coalesce(pr.margen_publico,0)/100) / 100) * 100;
      update precios set costo_unitario = v_cost,
        precio_publico  = case when coalesce(pr.margen_publico,0) > 0 then v_pp else pr.precio_publico end,
        precio_reventa  = case when coalesce(pr.margen_publico,0) > 0
                               then round(v_pp * case when public.norm_categoria(prod.categoria) = 'ARTICULO' then 0.87 else 0.93 end)
                               else pr.precio_reventa end,
        fecha_actualizacion = now()
      where id_precio = pr.id_precio;
      insert into historial_costos (id_producto, costo_anterior, costo_nuevo, origen_cambio, usuario_responsable)
      values (prod.id_producto, coalesce(pr.costo_unitario,0), v_cost, 'COMPRA', v_user);
    end if;

    v_nuevo := prod.stock_actual + v_cant;
    update productos set stock_actual = v_nuevo, fecha_actualizacion = now() where id_producto = prod.id_producto;
    insert into movimientos_stock (id_producto, tipo_movimiento, cantidad, stock_resultante, origen, referencia_id, usuario_responsable)
    values (prod.id_producto, 'ENTRADA', v_cant, v_nuevo, 'COMPRA', v_id::text, v_user);
  end loop;

  update cuentas_proveedor set saldo_deuda = coalesce(saldo_deuda,0) + v_total, fecha_actualizacion = now() where id_proveedor = p_id_proveedor;
  if not found then insert into cuentas_proveedor (id_proveedor, saldo_deuda) values (p_id_proveedor, v_total); end if;

  insert into auditoria (modulo, accion, descripcion, usuario_responsable)
  values ('COMPRAS', 'INGRESO_COMPRA', 'Compra '||p_tipo||' '||p_numero||' — Proveedor '||p_id_proveedor||' — Total $'||v_total, v_user);
  return v_id;
end $function$
;

-- funcion: registrar_movimiento_proveedor
CREATE OR REPLACE FUNCTION public.registrar_movimiento_proveedor(p_id_proveedor integer, p_tipo text, p_importe numeric, p_medio text DEFAULT NULL::text, p_fecha date DEFAULT CURRENT_DATE, p_referencia text DEFAULT NULL::text, p_obs text DEFAULT NULL::text)
 RETURNS numeric
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_saldo numeric; v_nuevo numeric; v_user text; v_mov int; v_cred boolean;
begin
  if not public.tiene_permiso('proveedores') then raise exception 'No autorizado'; end if;
  if p_tipo not in ('PAGO','NOTA_CREDITO','NOTA_DEBITO') then raise exception 'Tipo inválido'; end if;
  if p_importe is null or p_importe <= 0 then raise exception 'El importe debe ser mayor a cero'; end if;
  if p_tipo = 'PAGO' and coalesce(trim(p_medio),'') = '' then raise exception 'Falta el medio de pago'; end if;
  select saldo_deuda into v_saldo from cuentas_proveedor where id_proveedor = p_id_proveedor for update;
  if not found then
    if not exists (select 1 from proveedores where id_proveedor = p_id_proveedor) then raise exception 'Proveedor inexistente'; end if;
    insert into cuentas_proveedor (id_proveedor, saldo_deuda) values (p_id_proveedor, 0); v_saldo := 0;
  end if;
  v_cred := p_tipo in ('PAGO','NOTA_CREDITO');
  if v_cred and p_importe > coalesce(v_saldo,0) + 0.005 then raise exception 'El importe ($%) supera la deuda actual ($%)', p_importe, coalesce(v_saldo,0); end if;
  v_nuevo := case when v_cred then coalesce(v_saldo,0) - p_importe else coalesce(v_saldo,0) + p_importe end;
  select coalesce(nombre, auth.uid()::text) into v_user from perfiles where id = auth.uid();
  update cuentas_proveedor set saldo_deuda = v_nuevo, fecha_actualizacion = now() where id_proveedor = p_id_proveedor;
  insert into movimientos_cuenta_proveedor (id_proveedor, tipo, concepto, referencia_id, importe, saldo_resultante, usuario_responsable, fecha_operacion)
  values (p_id_proveedor, case when v_cred then 'CREDITO' else 'DEBITO' end,
          case p_tipo when 'PAGO' then 'Pago via '||p_medio else replace(p_tipo,'_',' ')||coalesce(': '||p_obs,'') end,
          p_referencia, p_importe, v_nuevo, v_user, p_fecha)
  returning id_movimiento_cc into v_mov;
  if p_tipo = 'PAGO' then
    insert into pagos_proveedor (id_proveedor, id_movimiento_cc, medio_pago, monto, numero_referencia, fecha_pago, observaciones, usuario_responsable)
    values (p_id_proveedor, v_mov, p_medio, p_importe, p_referencia, p_fecha, p_obs, v_user);
  end if;
  insert into auditoria (modulo, accion, descripcion, usuario_responsable)
  values ('PROVEEDORES', p_tipo, p_tipo||' $'||p_importe||' proveedor '||p_id_proveedor||'. Saldo $'||coalesce(v_saldo,0)||' → $'||v_nuevo, v_user);
  return v_nuevo;
end $function$
;

-- funcion: resolver_comprobante
CREATE OR REPLACE FUNCTION public.resolver_comprobante(p_id integer, p_accion text, p_nota text DEFAULT NULL::text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_user text; v_estado text;
begin
  if not public.es_admin() then raise exception 'No autorizado'; end if;
  if p_accion not in ('APROBAR','REVISAR') then raise exception 'Accion invalida'; end if;
  select estado into v_estado from comprobantes_compra where id_comprobante = p_id for update;
  if not found then raise exception 'Comprobante inexistente'; end if;
  if v_estado not in ('CARGADO','REVISAR') then raise exception 'El comprobante ya esta en estado %', v_estado; end if;
  select coalesce(nombre, auth.uid()::text) into v_user from perfiles where id = auth.uid();
  update comprobantes_compra
     set estado = case when p_accion = 'APROBAR' then 'APROBADO' else 'REVISAR' end,
         nota_revision = nullif(trim(coalesce(p_nota, '')), ''),
         aprobado_por = case when p_accion = 'APROBAR' then v_user else aprobado_por end,
         fecha_aprobacion = case when p_accion = 'APROBAR' then now() else fecha_aprobacion end
   where id_comprobante = p_id;
  return case when p_accion = 'APROBAR' then 'APROBADO' else 'REVISAR' end;
end $function$
;

-- funcion: resolver_comprobante
CREATE OR REPLACE FUNCTION public.resolver_comprobante(p_id integer, p_accion text, p_nota text DEFAULT NULL::text, p_cta_cte boolean DEFAULT NULL::boolean, p_stock boolean DEFAULT NULL::boolean)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ declare v_user text; v_estado text; begin if not public.es_admin() then raise exception 'No autorizado'; end if; if p_accion not in ('APROBAR','REVISAR') then raise exception 'Accion invalida'; end if; select estado into v_estado from comprobantes_compra where id_comprobante = p_id for update; if not found then raise exception 'Comprobante inexistente'; end if; if v_estado not in ('CARGADO','REVISAR') then raise exception 'El comprobante ya esta en estado %', v_estado; end if; select coalesce(nombre, auth.uid()::text) into v_user from perfiles where id = auth.uid(); update comprobantes_compra set estado = case when p_accion = 'APROBAR' then 'APROBADO' else 'REVISAR' end, nota_revision = nullif(trim(coalesce(p_nota, '')), ''), imputa_cta_cte = coalesce(p_cta_cte, imputa_cta_cte), imputa_stock = coalesce(p_stock, imputa_stock), aprobado_por = case when p_accion = 'APROBAR' then v_user else aprobado_por end, fecha_aprobacion = case when p_accion = 'APROBAR' then now() else fecha_aprobacion end where id_comprobante = p_id; return case when p_accion = 'APROBAR' then 'APROBADO' else 'REVISAR' end; end $function$
;

-- funcion: revision_comprobantes
CREATE OR REPLACE FUNCTION public.revision_comprobantes(p_estados text[] DEFAULT ARRAY['CARGADO'::text, 'REVISAR'::text])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ begin if not public.es_admin() then raise exception 'No autorizado'; end if; return coalesce((select jsonb_agg(row_to_json(t) order by t.fecha_comprobante desc, t.id_comprobante desc) from (select c.id_comprobante, c.estado, c.tipo_comprobante, c.numero_comprobante, c.fecha_comprobante, c.subtotal, c.total_iva, c.total_percepciones, c.total_comprobante, c.nota_revision, c.imputa_cta_cte, c.imputa_stock, p.razon_social as proveedor, p.cuit as proveedor_cuit, (select a.id_archivo_drive from archivos_procesados a where a.id_comprobante = c.id_comprobante limit 1) as id_archivo_drive, (select a.nombre from archivos_procesados a where a.id_comprobante = c.id_comprobante limit 1) as nombre_archivo, (select coalesce(jsonb_agg(jsonb_build_object('id_item', i.id_item, 'codigo', i.codigo_proveedor, 'descripcion', i.descripcion_original, 'cantidad', i.cantidad, 'precio', i.precio_unitario, 'dto', i.descuento_pct, 'importe', i.importe_total) order by i.id_item), '[]'::jsonb) from items_compra i where i.id_comprobante = c.id_comprobante) as items from comprobantes_compra c left join proveedores p on p.id_proveedor = c.id_proveedor where c.estado = any(p_estados)) t), '[]'::jsonb); end $function$
;

-- funcion: rol_actual
CREATE OR REPLACE FUNCTION public.rol_actual()
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ select rol from public.perfiles where id = auth.uid() $function$
;

-- funcion: tiene_permiso
CREATE OR REPLACE FUNCTION public.tiene_permiso(p text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce((select rol = 'administrador' or (rol = 'vendedor' and p = any(permisos))
                   from public.perfiles where id = auth.uid()), false)
$function$
;

-- funcion: validar_costos_producto
CREATE OR REPLACE FUNCTION public.validar_costos_producto(p_id_producto integer)
 RETURNS TABLE(id_producto integer, codigo_interno character varying, nombre character varying, costo_bd numeric, costo_comprobante numeric, diferencia_pct numeric, tiene_descrepancia boolean, ultimo_comprobante_fecha date)
 LANGUAGE plpgsql
AS $function$
BEGIN
  RETURN QUERY
  SELECT 
    p.id_producto,
    p.codigo_interno,
    p.nombre,
    pr.costo_unitario as costo_bd,
    ic.precio_unitario as costo_comprobante,
    CASE 
      WHEN ic.precio_unitario = 0 THEN NULL::NUMERIC
      ELSE ROUND(((pr.costo_unitario - ic.precio_unitario) / ic.precio_unitario * 100)::NUMERIC, 2)
    END as diferencia_pct,
    CASE 
      WHEN pr.costo_unitario != ic.precio_unitario THEN TRUE
      ELSE FALSE
    END as tiene_descrepancia,
    cc.fecha_comprobante as ultimo_comprobante_fecha
  FROM productos p
  LEFT JOIN precios pr ON p.id_producto = pr.id_producto
  LEFT JOIN (
    SELECT id_producto, precio_unitario, id_comprobante
    FROM items_compra 
    WHERE estado_coincidencia IN ('COINCIDENCIA', 'COINCIDE')
    ORDER BY id_item DESC
    LIMIT 1
  ) ic ON p.id_producto = ic.id_producto
  LEFT JOIN comprobantes_compra cc ON ic.id_comprobante = cc.id_comprobante
  WHERE p.id_producto = p_id_producto;
END;
$function$
;

-- funcion: validar_todos_costos
CREATE OR REPLACE FUNCTION public.validar_todos_costos()
 RETURNS TABLE(id_producto integer, codigo_interno character varying, nombre character varying, costo_bd numeric, costo_comprobante numeric, diferencia_pct numeric, tiene_descrepancia boolean, ultimo_comprobante_fecha date)
 LANGUAGE plpgsql
AS $function$
BEGIN
  RETURN QUERY
  SELECT 
    p.id_producto,
    p.codigo_interno,
    p.nombre,
    pr.costo_unitario as costo_bd,
    ic.precio_unitario as costo_comprobante,
    CASE 
      WHEN ic.precio_unitario = 0 THEN NULL::NUMERIC
      ELSE ROUND(((pr.costo_unitario - ic.precio_unitario) / ic.precio_unitario * 100)::NUMERIC, 2)
    END as diferencia_pct,
    CASE 
      WHEN pr.costo_unitario != ic.precio_unitario THEN TRUE
      ELSE FALSE
    END as tiene_descrepancia,
    cc.fecha_comprobante as ultimo_comprobante_fecha
  FROM productos p
  LEFT JOIN precios pr ON p.id_producto = pr.id_producto
  LEFT JOIN LATERAL (
    SELECT id_producto, precio_unitario, id_comprobante
    FROM items_compra 
    WHERE items_compra.id_producto = p.id_producto
    AND estado_coincidencia IN ('COINCIDENCIA', 'COINCIDE')
    ORDER BY id_item DESC
    LIMIT 1
  ) ic ON TRUE
  LEFT JOIN comprobantes_compra cc ON ic.id_comprobante = cc.id_comprobante
  ORDER BY p.id_producto ASC;
END;
$function$
;

-- funcion: vincular_duplicados
CREATE OR REPLACE FUNCTION public.vincular_duplicados(p_id_proveedor integer, p_descripcion text, p_id_producto integer, p_excluir_item integer)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
DECLARE
  v_count INTEGER;
BEGIN
  WITH actualizados AS (
    UPDATE items_compra ic
    SET id_producto = p_id_producto,
        estado_coincidencia = 'MANUAL'
    FROM comprobantes_compra cc
    WHERE ic.id_comprobante = cc.id_comprobante
      AND cc.id_proveedor = p_id_proveedor
      AND ic.descripcion_original = p_descripcion
      AND ic.id_producto IS NULL
      AND ic.id_item != p_excluir_item
      AND ic.estado_coincidencia NOT IN ('CREAR_NUEVO', 'IGNORAR', 'DESCARTADO')
    RETURNING ic.id_item
  )
  SELECT count(*) INTO v_count FROM actualizados;
  RETURN v_count;
END;
$function$
;

-- vista: catalogo_web
CREATE OR REPLACE VIEW public.catalogo_web AS
 SELECT p.id_producto,
    p.nombre,
    p.marca,
    p.descripcion,
    p.imagen_url,
    p.categoria,
    p.es_fraccion,
    p.tipo_fraccion,
    pr.precio_publico,
    true AS disponible,
    ( SELECT o.precio_oferta
           FROM ofertas o
          WHERE o.id_producto = p.id_producto AND o.activa AND o.desde <= now() AND (o.hasta IS NULL OR o.hasta > now())
          ORDER BY o.desde DESC
         LIMIT 1) AS precio_oferta
   FROM productos p
     LEFT JOIN precios pr ON pr.id_producto = p.id_producto
  WHERE p.estado::text = 'ACTIVO'::text AND p.visible_web;

-- vista: items_compra_pendientes_limpios
CREATE OR REPLACE VIEW public.items_compra_pendientes_limpios AS
 SELECT id_item,
    id_comprobante,
    id_producto,
    codigo_proveedor,
    descripcion_original,
    cantidad,
    precio_unitario,
    descuento_pct,
    importe_total,
    estado_coincidencia,
    factor_unidad,
    archivo_pdf_url
   FROM items_compra i
  WHERE id_producto IS NULL AND estado_coincidencia::text = 'SIN_COINCIDENCIA'::text AND NOT (EXISTS ( SELECT 1
           FROM items_compra i2
          WHERE i2.id_comprobante = i.id_comprobante AND i2.id_producto IS NOT NULL AND i2.descripcion_original::text ~~ concat('%', split_part(i.descripcion_original::text, ' x'::text, 1), '%')));

-- vista: panel_productos
CREATE OR REPLACE VIEW public.panel_productos AS
 SELECT p.id_producto,
    p.codigo_interno,
    p.nombre,
    p.marca,
    p.categoria,
    p.es_fraccion,
    p.tipo_fraccion,
    p.stock_actual,
    p.stock_minimo,
    p.estado,
    p.visible_web,
    pr.precio_publico,
    pr.precio_reventa,
    ( SELECT o.precio_oferta
           FROM ofertas o
          WHERE o.id_producto = p.id_producto AND o.activa AND o.desde <= now() AND (o.hasta IS NULL OR o.hasta > now())
          ORDER BY o.desde DESC
         LIMIT 1) AS precio_oferta
   FROM productos p
     LEFT JOIN precios pr ON pr.id_producto = p.id_producto
  WHERE es_staff();

-- vista: pedido_items
CREATE OR REPLACE VIEW public.pedido_items AS
 SELECT i.id_venta,
    p.nombre,
    p.es_fraccion,
    p.tipo_fraccion,
    i.cantidad,
    i.precio_unitario,
    i.importe_total
   FROM items_venta i
     JOIN ventas v ON v.id_venta = i.id_venta
     JOIN productos p ON p.id_producto = i.id_producto
     LEFT JOIN clientes c ON c.id_cliente = v.id_cliente
  WHERE es_staff() OR c.user_id = auth.uid();

-- vista: precios_venta
CREATE OR REPLACE VIEW public.precios_venta AS
 SELECT id_precio,
    id_producto,
    precio_publico,
    precio_reventa,
    fecha_actualizacion
   FROM precios
  WHERE tiene_permiso('productos.precios'::text) OR tiene_permiso('productos.costos'::text);

-- vista: v_costos_comprobante
CREATE OR REPLACE VIEW public.v_costos_comprobante AS
 SELECT DISTINCT ON (i.id_producto) i.id_producto,
    p.nombre,
    pv.razon_social AS proveedor,
    c.numero_comprobante,
    c.fecha_comprobante,
    c.id_comprobante,
    i.id_item,
    round(i.importe_total / NULLIF(i.cantidad, 0::numeric) / i.factor_unidad, 2) AS costo_comprobante,
    COALESCE(pr.costo_unitario, 0::numeric) AS costo_actual
   FROM items_compra i
     JOIN comprobantes_compra c USING (id_comprobante)
     JOIN proveedores pv ON pv.id_proveedor = c.id_proveedor
     JOIN productos p ON p.id_producto = i.id_producto
     LEFT JOIN precios pr ON pr.id_producto = i.id_producto
  WHERE c.estado::text = 'APROBADO'::text AND i.id_producto IS NOT NULL AND i.cantidad > 0::numeric AND i.importe_total > 0::numeric AND c.tipo_comprobante::text !~~* 'NOTA_%'::text
    AND i.importe_total / i.cantidad >= 5::numeric
  ORDER BY i.id_producto, c.fecha_comprobante DESC, i.id_item DESC;

-- trigger: comprobantes_compra
CREATE TRIGGER trg_imputa_cta_cte BEFORE INSERT OR UPDATE OF tipo_comprobante, id_proveedor ON comprobantes_compra FOR EACH ROW EXECUTE FUNCTION calc_imputa_cta_cte();

-- trigger: perfiles
CREATE TRIGGER proteger_perfil BEFORE UPDATE ON perfiles FOR EACH ROW EXECUTE FUNCTION proteger_perfil();

-- trigger: precios
CREATE TRIGGER trg_guardia_campos BEFORE INSERT OR UPDATE ON precios FOR EACH ROW EXECUTE FUNCTION guardia_campos_precios();

-- trigger: productos
CREATE TRIGGER trg_guardia_campos BEFORE INSERT OR UPDATE ON productos FOR EACH ROW EXECUTE FUNCTION guardia_campos_productos();

-- politica: acciones_item
CREATE POLICY acciones_item_auth ON public.acciones_item AS PERMISSIVE FOR ALL TO authenticated
  USING (true)
  WITH CHECK (true);

-- politica: ajustes_stock
CREATE POLICY web_admin_all ON public.ajustes_stock AS PERMISSIVE FOR ALL TO authenticated
  USING (tiene_permiso('productos'::text))
  WITH CHECK (tiene_permiso('productos'::text));

-- politica: ajustes_stock
CREATE POLICY web_staff_sel ON public.ajustes_stock AS PERMISSIVE FOR SELECT TO authenticated
  USING (es_staff());

-- politica: alertas_stock
CREATE POLICY web_admin_all ON public.alertas_stock AS PERMISSIVE FOR ALL TO authenticated
  USING (tiene_permiso('productos'::text))
  WITH CHECK (tiene_permiso('productos'::text));

-- politica: alertas_stock
CREATE POLICY web_staff_sel ON public.alertas_stock AS PERMISSIVE FOR SELECT TO authenticated
  USING (es_staff());

-- politica: alias_producto_proveedor
CREATE POLICY alias_admin ON public.alias_producto_proveedor AS PERMISSIVE FOR ALL TO authenticated
  USING (es_admin())
  WITH CHECK (es_admin());

-- politica: archivos_procesados
CREATE POLICY archivos_admin ON public.archivos_procesados AS PERMISSIVE FOR ALL TO authenticated
  USING (es_admin())
  WITH CHECK (es_admin());

-- politica: auditoria
CREATE POLICY web_admin_all ON public.auditoria AS PERMISSIVE FOR ALL TO authenticated
  USING (es_admin())
  WITH CHECK (es_admin());

-- politica: clientes
CREATE POLICY web_clientes_ins ON public.clientes AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK (es_staff());

-- politica: clientes
CREATE POLICY web_clientes_sel ON public.clientes AS PERMISSIVE FOR SELECT TO authenticated
  USING (((user_id = auth.uid()) OR es_staff()));

-- politica: clientes
CREATE POLICY web_clientes_upd ON public.clientes AS PERMISSIVE FOR UPDATE TO authenticated
  USING (es_staff())
  WITH CHECK (es_staff());

-- politica: comprobantes_compra
CREATE POLICY comprobantes_admin ON public.comprobantes_compra AS PERMISSIVE FOR ALL TO authenticated
  USING (es_admin())
  WITH CHECK (es_admin());

-- politica: comprobantes_compra
CREATE POLICY web_admin_all ON public.comprobantes_compra AS PERMISSIVE FOR ALL TO authenticated
  USING (tiene_permiso('compras'::text))
  WITH CHECK (tiene_permiso('compras'::text));

-- politica: configuracion
CREATE POLICY "configuracion admin escribe" ON public.configuracion AS PERMISSIVE FOR ALL TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM perfiles p
  WHERE ((p.id = auth.uid()) AND (p.rol = 'administrador'::text)))))
  WITH CHECK ((EXISTS ( SELECT 1
   FROM perfiles p
  WHERE ((p.id = auth.uid()) AND (p.rol = 'administrador'::text)))));

-- politica: configuracion
CREATE POLICY "configuracion lectura publica" ON public.configuracion AS PERMISSIVE FOR SELECT TO public
  USING (true);

-- politica: configuraciones_mapeo
CREATE POLICY web_admin_all ON public.configuraciones_mapeo AS PERMISSIVE FOR ALL TO authenticated
  USING (tiene_permiso('proveedores'::text))
  WITH CHECK (tiene_permiso('proveedores'::text));

-- politica: cuentas_proveedor
CREATE POLICY web_admin_all ON public.cuentas_proveedor AS PERMISSIVE FOR ALL TO authenticated
  USING (tiene_permiso('proveedores'::text))
  WITH CHECK (tiene_permiso('proveedores'::text));

-- politica: historial_costos
CREATE POLICY web_admin_all ON public.historial_costos AS PERMISSIVE FOR ALL TO authenticated
  USING (tiene_permiso('productos.costos'::text))
  WITH CHECK (tiene_permiso('productos.costos'::text));

-- politica: historial_costos_producto
CREATE POLICY web_admin_all ON public.historial_costos_producto AS PERMISSIVE FOR ALL TO authenticated
  USING (tiene_permiso('productos.costos'::text))
  WITH CHECK (tiene_permiso('productos.costos'::text));

-- politica: historial_precios
CREATE POLICY web_admin_all ON public.historial_precios AS PERMISSIVE FOR ALL TO authenticated
  USING (tiene_permiso('productos.costos'::text))
  WITH CHECK (tiene_permiso('productos.costos'::text));

-- politica: items_compra
CREATE POLICY items_compra_admin ON public.items_compra AS PERMISSIVE FOR ALL TO authenticated
  USING (es_admin())
  WITH CHECK (es_admin());

-- politica: items_compra
CREATE POLICY web_admin_all ON public.items_compra AS PERMISSIVE FOR ALL TO authenticated
  USING (tiene_permiso('compras'::text))
  WITH CHECK (tiene_permiso('compras'::text));

-- politica: items_venta
CREATE POLICY web_items_venta_ins ON public.items_venta AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK (es_staff());

-- politica: items_venta
CREATE POLICY web_items_venta_sel ON public.items_venta AS PERMISSIVE FOR SELECT TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM ventas v
  WHERE (v.id_venta = items_venta.id_venta))));

-- politica: margenes_categoria
CREATE POLICY web_admin_all ON public.margenes_categoria AS PERMISSIVE FOR ALL TO authenticated
  USING (tiene_permiso('productos'::text))
  WITH CHECK (tiene_permiso('productos'::text));

-- politica: margenes_categoria
CREATE POLICY web_staff_sel ON public.margenes_categoria AS PERMISSIVE FOR SELECT TO authenticated
  USING (es_staff());

-- politica: medios_pago
CREATE POLICY web_admin_all ON public.medios_pago AS PERMISSIVE FOR ALL TO authenticated
  USING (es_admin())
  WITH CHECK (es_admin());

-- politica: medios_pago
CREATE POLICY web_medios_sel ON public.medios_pago AS PERMISSIVE FOR SELECT TO authenticated
  USING (true);

-- politica: movimientos_cuenta_proveedor
CREATE POLICY web_admin_all ON public.movimientos_cuenta_proveedor AS PERMISSIVE FOR ALL TO authenticated
  USING (tiene_permiso('proveedores'::text))
  WITH CHECK (tiene_permiso('proveedores'::text));

-- politica: movimientos_stock
CREATE POLICY web_admin_all ON public.movimientos_stock AS PERMISSIVE FOR ALL TO authenticated
  USING ((tiene_permiso('productos'::text) OR tiene_permiso('ingreso'::text) OR tiene_permiso('compras'::text)))
  WITH CHECK ((tiene_permiso('productos'::text) OR tiene_permiso('ingreso'::text) OR tiene_permiso('compras'::text)));

-- politica: movimientos_stock
CREATE POLICY web_staff_sel ON public.movimientos_stock AS PERMISSIVE FOR SELECT TO authenticated
  USING (es_staff());

-- politica: ofertas
CREATE POLICY web_admin_all ON public.ofertas AS PERMISSIVE FOR ALL TO authenticated
  USING (tiene_permiso('ofertas'::text))
  WITH CHECK (tiene_permiso('ofertas'::text));

-- politica: ofertas
CREATE POLICY web_ofertas_sel ON public.ofertas AS PERMISSIVE FOR SELECT TO anon, authenticated
  USING (((activa AND (desde <= now()) AND ((hasta IS NULL) OR (hasta > now()))) OR es_staff()));

-- politica: pagos
CREATE POLICY web_pagos_ins ON public.pagos AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK (es_staff());

-- politica: pagos
CREATE POLICY web_staff_sel ON public.pagos AS PERMISSIVE FOR SELECT TO authenticated
  USING (es_staff());

-- politica: pagos_proveedor
CREATE POLICY web_admin_all ON public.pagos_proveedor AS PERMISSIVE FOR ALL TO authenticated
  USING (tiene_permiso('proveedores'::text))
  WITH CHECK (tiene_permiso('proveedores'::text));

-- politica: perfiles
CREATE POLICY web_perfiles_sel ON public.perfiles AS PERMISSIVE FOR SELECT TO authenticated
  USING (((id = auth.uid()) OR es_staff()));

-- politica: perfiles
CREATE POLICY web_perfiles_upd ON public.perfiles AS PERMISSIVE FOR UPDATE TO authenticated
  USING (((id = auth.uid()) OR es_admin()))
  WITH CHECK ((es_admin() OR (rol = rol_actual())));

-- politica: precios
CREATE POLICY precios_admin ON public.precios AS PERMISSIVE FOR ALL TO authenticated
  USING (es_admin())
  WITH CHECK (es_admin());

-- politica: precios
CREATE POLICY web_admin_all ON public.precios AS PERMISSIVE FOR ALL TO authenticated
  USING (tiene_permiso('productos.costos'::text))
  WITH CHECK (tiene_permiso('productos.costos'::text));

-- politica: productos
CREATE POLICY productos_admin ON public.productos AS PERMISSIVE FOR ALL TO authenticated
  USING (es_admin())
  WITH CHECK (es_admin());

-- politica: productos
CREATE POLICY productos_cliente ON public.productos AS PERMISSIVE FOR SELECT TO authenticated
  USING ((((estado)::text = 'ACTIVO'::text) AND visible_web));

-- politica: productos
CREATE POLICY web_admin_all ON public.productos AS PERMISSIVE FOR ALL TO authenticated
  USING (tiene_permiso('productos'::text))
  WITH CHECK (tiene_permiso('productos'::text));

-- politica: productos
CREATE POLICY web_staff_sel ON public.productos AS PERMISSIVE FOR SELECT TO authenticated
  USING (es_staff());

-- politica: propuestas_compra
CREATE POLICY web_admin_all ON public.propuestas_compra AS PERMISSIVE FOR ALL TO authenticated
  USING (tiene_permiso('propuestas'::text))
  WITH CHECK (tiene_permiso('propuestas'::text));

-- politica: propuestas_mapeo
CREATE POLICY propuestas_admin ON public.propuestas_mapeo AS PERMISSIVE FOR ALL TO authenticated
  USING (es_admin())
  WITH CHECK (es_admin());

-- politica: proveedores
CREATE POLICY proveedores_admin ON public.proveedores AS PERMISSIVE FOR ALL TO authenticated
  USING (es_admin())
  WITH CHECK (es_admin());

-- politica: proveedores
CREATE POLICY web_admin_all ON public.proveedores AS PERMISSIVE FOR ALL TO authenticated
  USING (tiene_permiso('proveedores'::text))
  WITH CHECK (tiene_permiso('proveedores'::text));

-- politica: tmp_ocr
CREATE POLICY tmp_ocr_admin ON public.tmp_ocr AS PERMISSIVE FOR ALL TO authenticated
  USING (es_admin())
  WITH CHECK (es_admin());

-- politica: usuarios_autorizados
CREATE POLICY web_admin_all ON public.usuarios_autorizados AS PERMISSIVE FOR ALL TO authenticated
  USING (es_admin())
  WITH CHECK (es_admin());

-- politica: ventas
CREATE POLICY web_ventas_ins ON public.ventas AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK (es_staff());

-- politica: ventas
CREATE POLICY web_ventas_sel ON public.ventas AS PERMISSIVE FOR SELECT TO authenticated
  USING ((es_staff() OR (EXISTS ( SELECT 1
   FROM clientes c
  WHERE ((c.id_cliente = ventas.id_cliente) AND (c.user_id = auth.uid()))))));

-- politica: ventas
CREATE POLICY web_ventas_upd ON public.ventas AS PERMISSIVE FOR UPDATE TO authenticated
  USING (es_admin())
  WITH CHECK (es_admin());
