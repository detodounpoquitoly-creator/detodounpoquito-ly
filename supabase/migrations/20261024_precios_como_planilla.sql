-- Precios como la planilla Prod (Drive "Comprobantes Recibidos/Prod", hoja Cod):
--   precio = ceil(costo neto con descuento × (1 + IVA + percepción + retención) × (1 + margen) / 100) × 100
--   reventa = 87% del público en ARTÍCULOS y 93% en el resto.
-- Hasta ahora el margen se aplicaba sobre el costo neto (sin IVA): los precios sugeridos salían ~20% abajo.

-- 1. Percepción y retención por producto (IVA sale de productos.tiene_iva).
alter table public.productos
  add column if not exists percepcion_pct numeric(5,2) not null default 0,
  add column if not exists retencion_pct numeric(5,2) not null default 0;

-- Valores de la planilla (Nestlé 2,5% + 3%, Distribuidora Urquiza 2,5%, Descartables Caromar 3% / 2,5%).
update public.productos p set percepcion_pct = v.perc, retencion_pct = v.ret
from (values
    ('DA2B6182', 3.00, 0.00),
    ('8F27B2E9', 2.50, 3.00),
    ('1C92FD31', 2.50, 3.00),
    ('2C506AE1', 2.50, 3.00),
    ('4FD1798A', 2.50, 3.00),
    ('03A7F7A4', 2.50, 3.00),
    ('7227F6D4', 2.50, 3.00),
    ('AEAD804D', 2.50, 3.00),
    ('1FCD3EE3', 2.50, 3.00),
    ('E0DE87B3', 2.50, 3.00),
    ('3AD476A7', 2.50, 3.00),
    ('C9FFF55A', 2.50, 3.00),
    ('0D425B4E', 2.50, 3.00),
    ('1D675EEE', 2.50, 3.00),
    ('0DA6070A', 2.50, 3.00),
    ('201EA5A1', 2.50, 3.00),
    ('DF990BF5', 2.50, 3.00),
    ('DD6FBF4F', 2.50, 3.00),
    ('B2AFD603', 2.50, 3.00),
    ('3115E585', 2.50, 3.00),
    ('7C56F6D8', 2.50, 3.00),
    ('B063573C', 2.50, 3.00),
    ('DB93B168', 2.50, 3.00),
    ('73A1EF42', 2.50, 3.00),
    ('31E3E7CB', 2.50, 3.00),
    ('7F8B2008', 2.50, 3.00),
    ('7B8163EC', 2.50, 3.00),
    ('3F730569', 2.50, 3.00),
    ('B25A9B1C', 2.50, 3.00),
    ('26A1B51D', 2.50, 3.00),
    ('9239322D', 3.00, 2.50),
    ('D9B826DD', 2.50, 0.00),
    ('0A6A8459', 2.50, 0.00),
    ('E1A61D28', 2.50, 0.00),
    ('4E6A9541', 3.00, 0.00),
    ('4E5A31BA', 2.50, 3.00),
    ('260D72EF', 2.50, 3.00),
    ('4ACB86C8', 2.50, 3.00),
    ('CA5D8E93', 2.50, 3.00),
    ('3C1318F0', 2.50, 3.00),
    ('40D2364E', 2.50, 3.00),
    ('F74B373E', 2.50, 3.00),
    ('1053EFB7', 2.50, 3.00),
    ('C3D5F268', 2.50, 0.00),
    ('99DFDF3B', 2.50, 0.00),
    ('465E1F87', 2.50, 0.00),
    ('E4F7B577', 2.50, 0.00),
    ('516EA62B', 2.50, 0.00),
    ('5D5176F2', 2.50, 0.00),
    ('41E9067B', 2.50, 0.00),
    ('FD46E199', 2.50, 0.00)
) v(cod, perc, ret)
where upper(p.codigo_interno) = v.cod;

-- 2. Márgenes de la planilla (sobre costo con impuestos). Fracciones de 1/3/5 kg o unidades: x1/x3/x5; kg = x1.
update public.margenes_categoria m set margen = v.margen
from (values
    ('ALIMENTOS', 'No', 41), ('ALIMENTOS', 'kg', 80),
    ('ALIMENTOS', 'x1', 80), ('ALIMENTOS', 'x3', 63), ('ALIMENTOS', 'x5', 56),
    ('ARTICULOS', 'No', 70), ('ARTICULOS', 'x1', 70), ('ARTICULOS', 'x3', 48), ('ARTICULOS', 'x5', 41),
    ('QUIMICOS', 'No', 58)
) v(categoria, presentacion, margen)
where m.categoria = v.categoria and m.presentacion = v.presentacion;

-- 3. Los márgenes ya guardados (pocos, calculados sobre el neto) pasan a la nueva base para no inflar precios al recalcular.
update public.precios pr set
  margen_publico = round((pr.precio_publico / b.base - 1) * 100, 2),
  margen_reventa = round((pr.precio_reventa / b.base - 1) * 100, 2)
from (select p.id_producto, x.costo_unitario * (1 + case when p.tiene_iva then 0.21 else 0 end + p.percepcion_pct/100 + p.retencion_pct/100) base
      from public.productos p join public.precios x using (id_producto)) b
where b.id_producto = pr.id_producto and b.base > 0 and pr.precio_publico > 0
  and (coalesce(pr.margen_publico,0) <> 0 or coalesce(pr.margen_reventa,0) <> 0);

-- 4. Categoría normalizada (sin tildes, mayúsculas, singular) para elegir el % de reventa.
create or replace function public.norm_categoria(c text) returns text
 language sql immutable set search_path to 'public'
as $$ select regexp_replace(upper(translate(coalesce(c,''), 'áéíóúÁÉÍÓÚ', 'aeiouAEIOU')), 'S$', '') $$;

-- 5. registrar_compra: el recálculo automático usa la misma fórmula.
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

-- 6. Percepción y retención mueven el precio: solo con permiso de costos.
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
