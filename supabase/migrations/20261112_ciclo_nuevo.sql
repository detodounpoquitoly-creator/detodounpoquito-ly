-- Proceso nuevo de comprobantes en PARALELO. No modifica tablas ni funciones existentes.
-- Copia de: archivos_procesados, proveedores, comprobantes_compra, items_compra,
-- movimientos_cuenta_proveedor (supabase/schema/schema.sql) y de cargar_comprobante_json.
-- Lectura compartida sin cambios: alias_producto_proveedor, productos.
-- NO aplicar sin aprobación explícita.

-- 1) Proveedores propios del proceso nuevo
CREATE TABLE IF NOT EXISTS public.proveedores_nuevo (
  id_proveedor serial PRIMARY KEY,
  razon_social varchar(200) NOT NULL,
  cuit varchar(15) UNIQUE,
  condicion_iva varchar(30) NOT NULL DEFAULT 'RESPONSABLE_INSCRIPTO',
  telefono varchar(30),
  email varchar(150),
  direccion varchar(200),
  estado varchar(20) NOT NULL DEFAULT 'ACTIVO',
  fecha_creacion timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  documento_cta_cte text NOT NULL DEFAULT 'FACTURA',
  CONSTRAINT chk_doc_cta_cte_nuevo CHECK (documento_cta_cte = ANY (ARRAY['FACTURA'::text, 'REMITO'::text]))
);
ALTER TABLE public.proveedores_nuevo ENABLE ROW LEVEL SECURITY;

-- 2) Estado por archivo del proceso nuevo
CREATE TABLE IF NOT EXISTS public.archivos_procesados_nuevo (
  id_archivo_drive text PRIMARY KEY,
  nombre text NOT NULL,
  tipo_documento text NOT NULL,
  numero_comprobante text,
  fecha_documento date,
  estado text NOT NULL,
  id_proveedor integer,
  id_comprobante integer,
  id_movimiento_cc integer,
  fecha_registro timestamp NOT NULL DEFAULT now(),
  CONSTRAINT archivos_procesados_nuevo_estado_check CHECK (estado = ANY (ARRAY['pendiente'::text, 'revision'::text, 'procesado'::text])),
  CONSTRAINT archivos_procesados_nuevo_tipo_check CHECK (tipo_documento = ANY (ARRAY['factura'::text, 'pago'::text, 'remito'::text, 'no_valido'::text, 'otro'::text]))
);
ALTER TABLE public.archivos_procesados_nuevo ENABLE ROW LEVEL SECURITY;

-- 3) Comprobantes del proceso nuevo
CREATE TABLE IF NOT EXISTS public.comprobantes_compra_nuevo (
  id_comprobante serial PRIMARY KEY,
  id_proveedor integer NOT NULL REFERENCES public.proveedores_nuevo(id_proveedor),
  tipo_comprobante varchar(20) NOT NULL,
  numero_comprobante varchar(30) NOT NULL,
  fecha_comprobante date NOT NULL,
  subtotal numeric(14,2) NOT NULL DEFAULT 0.00,
  total_iva numeric(14,2) NOT NULL DEFAULT 0.00,
  total_percepciones numeric(14,2) NOT NULL DEFAULT 0.00,
  total_comprobante numeric(14,2) NOT NULL DEFAULT 0.00,
  estado varchar(20) NOT NULL DEFAULT 'PENDIENTE',
  usuario_responsable varchar(150) NOT NULL,
  fecha_registro timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  nota_revision text,
  aprobado_por text,
  fecha_aprobacion timestamp,
  imputa_cta_cte boolean NOT NULL DEFAULT true,
  imputa_stock boolean NOT NULL DEFAULT true,
  cta_cte_aplicada_at timestamptz,
  id_archivo_drive text,
  conciliacion jsonb,
  CONSTRAINT comprobantes_compra_nuevo_unico UNIQUE (id_proveedor, tipo_comprobante, numero_comprobante)
);
ALTER TABLE public.comprobantes_compra_nuevo ENABLE ROW LEVEL SECURITY;

-- 4) Ítems del proceso nuevo (id_producto apunta a productos existente, solo lectura)
CREATE TABLE IF NOT EXISTS public.items_compra_nuevo (
  id_item serial PRIMARY KEY,
  id_comprobante integer NOT NULL REFERENCES public.comprobantes_compra_nuevo(id_comprobante) ON DELETE CASCADE,
  id_producto integer REFERENCES public.productos(id_producto),
  codigo_proveedor varchar(50),
  descripcion_original varchar(250) NOT NULL,
  cantidad numeric(10,2) NOT NULL,
  precio_unitario numeric(12,2) NOT NULL,
  descuento_pct numeric(5,2) NOT NULL DEFAULT 0.00,
  importe_total numeric(14,2) NOT NULL,
  estado_coincidencia varchar(20) NOT NULL DEFAULT 'PENDIENTE',
  factor_unidad numeric NOT NULL DEFAULT 1,
  archivo_pdf_url text,
  accion text
);
ALTER TABLE public.items_compra_nuevo ENABLE ROW LEVEL SECURITY;

-- 5) Cuenta corriente del proceso nuevo (separada de la real)
CREATE TABLE IF NOT EXISTS public.movimientos_cuenta_proveedor_nuevo (
  id_movimiento_cc serial PRIMARY KEY,
  id_proveedor integer NOT NULL REFERENCES public.proveedores_nuevo(id_proveedor),
  tipo varchar(30) NOT NULL,
  concepto varchar(200) NOT NULL,
  referencia_id varchar(100),
  importe numeric(14,2) NOT NULL,
  saldo_resultante numeric(14,2) NOT NULL,
  usuario_responsable varchar(150) NOT NULL,
  fecha_operacion date NOT NULL,
  fecha_registro timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  es_credito boolean DEFAULT false
);
ALTER TABLE public.movimientos_cuenta_proveedor_nuevo ENABLE ROW LEVEL SECURITY;

-- 6) Función copia: cargar_comprobante_json_nuevo (cuerpo copiado de cargar_comprobante_json, tablas _nuevo)
CREATE OR REPLACE FUNCTION public.cargar_comprobante_json_nuevo(p_file text, p_nombre text, x jsonb, p_usuario text DEFAULT 'carga-ciclo-nuevo')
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
  select estado into v_prev from archivos_procesados_nuevo where id_archivo_drive = p_file;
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
    insert into archivos_procesados_nuevo(id_archivo_drive,nombre,tipo_documento,numero_comprobante,fecha_documento,estado)
    values (p_file,p_nombre,v_tipo_doc,v_num,v_fecha,'revision')
    on conflict (id_archivo_drive) do update set nombre=excluded.nombre,tipo_documento=excluded.tipo_documento,
      numero_comprobante=excluded.numero_comprobante,fecha_documento=excluded.fecha_documento,estado='revision';
    return jsonb_build_object('estado','revision');
  end if;

  if v_cuit <> '' then
    select id_proveedor into v_prov from proveedores_nuevo where regexp_replace(coalesce(cuit,''),'\D','','g') = v_cuit limit 1;
  end if;
  if v_prov is null and v_rs is not null then
    select id_proveedor into v_prov from proveedores_nuevo where razon_social ilike v_rs limit 1;
  end if;
  if v_prov is null then
    insert into proveedores_nuevo(razon_social,cuit,estado)
    values (coalesce(v_rs,'CUIT '||v_cuit),
            case when length(v_cuit)=11 then substr(v_cuit,1,2)||'-'||substr(v_cuit,3,8)||'-'||substr(v_cuit,11) end,'ACTIVO')
    returning id_proveedor into v_prov;
  end if;

  v_tipo := upper(coalesce(x->>'tipo_comprobante','OTRO'));
  select id_comprobante into v_dup from comprobantes_compra_nuevo
   where id_proveedor=v_prov and tipo_comprobante=v_tipo and numero_comprobante=v_num limit 1;
  if v_dup is not null then
    insert into archivos_procesados_nuevo(id_archivo_drive,nombre,tipo_documento,numero_comprobante,fecha_documento,estado,id_proveedor,id_comprobante)
    values (p_file,p_nombre,v_tipo_doc,v_num,v_fecha,'revision',v_prov,v_dup)
    on conflict (id_archivo_drive) do update set estado='revision',id_proveedor=v_prov,id_comprobante=v_dup;
    return jsonb_build_object('estado','duplicado','id_comprobante',v_dup);
  end if;

  v_sub := nullif(x->>'subtotal','')::numeric;
  insert into comprobantes_compra_nuevo(id_proveedor,tipo_comprobante,numero_comprobante,fecha_comprobante,subtotal,total_iva,
    total_percepciones,total_comprobante,estado,usuario_responsable)
  values (v_prov,v_tipo,v_num,v_fecha,v_sub,nullif(x->>'iva','')::numeric,nullif(x->>'percepciones','')::numeric,
    nullif(x->>'total','')::numeric,'CARGADO',p_usuario)
  returning id_comprobante into v_comp;

  for it in select * from jsonb_array_elements(coalesce(x->'items','[]'::jsonb)) loop
    continue when coalesce(it->>'descripcion','') = '';
    v_idprod := null;
    select id_producto into v_idprod from alias_producto_proveedor
     where id_proveedor=v_prov and lower(regexp_replace(trim(descripcion_original),'\s+',' ','g')) = lower(regexp_replace(trim(it->>'descripcion'),'\s+',' ','g')) limit 1;
    insert into items_compra_nuevo(id_comprobante,id_producto,codigo_proveedor,descripcion_original,cantidad,precio_unitario,
      descuento_pct,importe_total,estado_coincidencia)
    values (v_comp,v_idprod,nullif(it->>'codigo',''),it->>'descripcion',coalesce(nullif(it->>'cantidad','')::numeric,0),
      coalesce(nullif(it->>'precio_unitario','')::numeric,0),nullif(it->>'descuento_pct','')::numeric,
      coalesce(nullif(it->>'importe','')::numeric,0),case when v_idprod is null then 'SIN_COINCIDENCIA' else 'COINCIDE' end);
    v_items := v_items + 1;
    if v_idprod is null then v_sin := v_sin + 1; end if;
  end loop;

  select coalesce(sum(importe_total),0) into v_suma from items_compra_nuevo where id_comprobante=v_comp;
  v_cuadra := coalesce(v_sub,0) > 0 and abs(v_suma - v_sub)/v_sub <= 0.03;
  if not v_cuadra then update comprobantes_compra_nuevo set estado='REVISAR' where id_comprobante=v_comp; end if;

  insert into archivos_procesados_nuevo(id_archivo_drive,nombre,tipo_documento,numero_comprobante,fecha_documento,estado,id_proveedor,id_comprobante)
  values (p_file,p_nombre,v_tipo_doc,v_num,v_fecha,'procesado',v_prov,v_comp)
  on conflict (id_archivo_drive) do update set nombre=excluded.nombre,tipo_documento=excluded.tipo_documento,
    numero_comprobante=excluded.numero_comprobante,fecha_documento=excluded.fecha_documento,estado='procesado',
    id_proveedor=v_prov,id_comprobante=v_comp;

  return jsonb_build_object('estado','procesado','id_comprobante',v_comp,'id_proveedor',v_prov,'items',v_items,'cuadra',v_cuadra,'sin_coincidencia',v_sin);
end $function$;
