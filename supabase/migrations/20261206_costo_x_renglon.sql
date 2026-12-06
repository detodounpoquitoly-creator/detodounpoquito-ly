-- 20261206_costo_x_renglon.sql
-- Comparación y aplicación de costos con X (sin descuento, sin IVA, sin percepciones) en TODOS lados.
--
-- Regla única (espejo de lib/costo-renglon.ts):
--   D = descuento_pct del renglón. Si viene 0 pero el importe es menor que cantidad × precio,
--       se deriva del importe: 1 − importe_total / (cantidad × precio_unitario).
--   X = importe_total ÷ (1 − D/100) ÷ cantidad ÷ factor_unidad
--
-- Por qué: el papel trae dos convenciones y las dos son válidas:
--   - La Red imprime el precio YA con el descuento (importe = cantidad × precio).
--   - Nestlé / Vigil / Urquiza / Iriarte imprimen el precio bruto (importe = cantidad × precio × (1 − D)).
-- La regla anterior (X = precio / factor) tomaba el neto en La Red y la comparación contra
-- productos.costo_base (que guarda X) mostraba una baja falsa: 5.951,05 vs 6.425,00 = −7,4%,
-- cuando el X real es 6.468,53 = +0,7%. Con D = 0 la fórmula queda igual que antes.
-- D ≥ 90 (bonificaciones/obsequios, p. ej. 99,98%) no tiene X: el renglón no aplica costo.
--
-- Recrea: costo_x_renglon, descuento_renglon, aprobar_comprobante, v_costos_comprobante,
--         aplicar_costos_comprobantes, v_costos_bajaron y v_costos_subieron.
-- No toca crear_venta, stock, cuentas corrientes ni datos existentes.
-- Se puede correr más de una vez (create or replace).

-- ─────────────────────────────────────────────────────────────────────────────
-- 1) Helpers: D% y X de un renglón
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.descuento_renglon(
  p_cantidad numeric,
  p_precio numeric,
  p_importe numeric,
  p_descuento_pct numeric
) returns numeric
language plpgsql immutable
as $function$
declare
  v_d numeric := coalesce(p_descuento_pct, 0);
begin
  -- El Dto impreso manda (La Red lo trae aunque el precio ya esté neto).
  if v_d > 0.01 then return round(v_d, 2); end if;
  -- Sin Dto impreso: si el importe es menor que cantidad × precio, el descuento está en el importe.
  if coalesce(p_cantidad, 0) > 0 and coalesce(p_precio, 0) > 0 then
    v_d := round((1 - coalesce(p_importe, 0) / (p_precio * p_cantidad)) * 100, 2);
    if v_d >= 0.01 then return v_d; end if;
  end if;
  return 0;
end
$function$;

create or replace function public.costo_x_renglon(
  p_cantidad numeric,
  p_precio numeric,
  p_importe numeric,
  p_descuento_pct numeric,
  p_factor numeric
) returns numeric
language plpgsql immutable
as $function$
declare
  v_d numeric;
  v_factor numeric := coalesce(nullif(p_factor, 0), 1);
begin
  if coalesce(p_cantidad, 0) <= 0 or coalesce(p_importe, 0) <= 0 or v_factor <= 0 then return 0; end if;
  v_d := public.descuento_renglon(p_cantidad, p_precio, p_importe, p_descuento_pct);
  if v_d >= 90 then return 0; end if; -- bonificación: no hay costo que comparar
  return round(p_importe / (1 - v_d / 100) / p_cantidad / v_factor, 2);
end
$function$;

-- ─────────────────────────────────────────────────────────────────────────────
-- 2) Aprobar: el costo aplicado es X, con el D% del renglón
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.aprobar_comprobante(
  p_id integer,
  p_aprobar boolean,
  p_nota text default null::text,
  p_sin_costo integer[] default null::integer[]
) returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  c comprobantes_compra%rowtype;
  v_user text;
  v_nota text := nullif(trim(coalesce(p_nota, '')), '');
  v_cta text := 'sin_accion'; v_stk text := 'sin_accion'; v_cto text := 'sin_accion'; v_regla boolean;
  r record; prod record;
  v_marca text; v_cant numeric; v_nuevo numeric; v_ant numeric;
  v_cc jsonb := null;
  v_st_n int := 0; v_st_ya int := 0;
  v_co_n int := 0; v_bajas jsonb := '[]'::jsonb;
begin
  if not public.es_admin() then raise exception 'No autorizado'; end if;
  select * into c from comprobantes_compra where id_comprobante = p_id for update;
  if not found then raise exception 'Comprobante inexistente'; end if;
  if c.estado not in ('BORRADOR', 'CARGADO', 'REVISAR') then
    raise exception 'El comprobante ya está en estado %', c.estado;
  end if;
  select coalesce(nombre, auth.uid()::text) into v_user from perfiles where id = auth.uid();
  v_user := coalesce(v_user, 'admin');

  -- NO: no se aplica nada.
  if p_aprobar is not true then
    update comprobantes_compra set estado = 'REVISAR', nota_revision = coalesce(v_nota, nota_revision)
     where id_comprobante = p_id;
    insert into auditoria (modulo, accion, descripcion, usuario_responsable)
    values ('COMPRAS', 'APROBAR_NO', 'Comprobante ' || c.numero_comprobante || ' (id ' || p_id || '): Aprobar = NO, sin efectos', v_user);
    return jsonb_build_object('estado', 'REVISAR', 'aprobado', false);
  end if;

  -- Requeridos.
  if c.id_proveedor is null or c.tipo_comprobante is null or c.fecha_comprobante is null then
    raise exception 'Faltan requeridos: proveedor, tipo y fecha del comprobante';
  end if;
  if c.numero_comprobante is null or c.numero_comprobante ~ '^(BORRADOR|TRANSF)-' then
    raise exception 'Completá el número del comprobante antes de aprobar';
  end if;

  -- Regla proveedor + tipo: única fuente de efectos.
  select accion_cta_cte, accion_stock, accion_costo into v_cta, v_stk, v_cto
    from regla_impacto_proveedor where id_proveedor = c.id_proveedor and tipo_comprobante = c.tipo_comprobante;
  v_regla := found;
  if not v_regla then v_cta := 'sin_accion'; v_stk := 'sin_accion'; v_cto := 'sin_accion'; end if;
  v_cta := coalesce(c.efecto_cta_cte, v_cta);
  v_stk := coalesce(c.efecto_stock, v_stk);
  v_cto := coalesce(c.efecto_costo, v_cto);

  if v_cta <> 'sin_accion' and not (coalesce(c.total_comprobante, 0) > 0) then
    raise exception 'Completá el total del comprobante: sin total no se imputa a la cuenta corriente';
  end if;
  if exists (select 1 from items_compra where id_comprobante = p_id and id_producto is null
              and coalesce(estado_coincidencia, '') not in ('CREAR_NUEVO', 'IGNORAR', 'DESCARTADO')) then
    raise exception 'El comprobante todavía tiene ítems sin vincular';
  end if;
  if v_stk <> 'sin_accion' and v_cta = 'sin_accion' and not exists (
       select 1 from items_compra where id_comprobante = p_id and id_producto is not null
          and coalesce(estado_coincidencia, '') not in ('IGNORAR', 'DESCARTADO')) then
    raise exception 'Para mover stock, el comprobante tiene que tener renglones vinculados a un producto';
  end if;

  update comprobantes_compra
     set estado = 'APROBADO',
         nota_revision = coalesce(v_nota, nota_revision),
         imputa_cta_cte = v_cta <> 'sin_accion',
         imputa_stock = v_stk <> 'sin_accion',
         imputa_costo = v_cto <> 'sin_accion',
         aprobado_por = v_user,
         fecha_aprobacion = now()
   where id_comprobante = p_id;

  -- 1) Cuenta corriente: el signo sale de la regla (signo_cta_cte_comprobante). Si ya estaba, solo se marca.
  if v_cta <> 'sin_accion' then
    v_cc := aplicar_cta_cte(false, p_id);
  end if;

  -- 2) Stock por ítem, con la marca comprobante:<id>:item:<id> para no aplicarlo dos veces
  --    (también respeta la marca vieja por comprobante: origen COMPRA, referencia_id = id).
  if v_stk <> 'sin_accion' then
    for r in
      select i.id_item, i.id_producto, i.cantidad, coalesce(nullif(i.factor_unidad, 0), 1) as factor
        from items_compra i
       where i.id_comprobante = p_id and i.id_producto is not null and i.cantidad > 0
         and coalesce(i.estado_coincidencia, '') not in ('IGNORAR', 'DESCARTADO')
       order by i.id_item
    loop
      v_marca := 'comprobante:' || p_id || ':item:' || r.id_item;
      if exists (select 1 from movimientos_stock where referencia_id = v_marca)
         or exists (select 1 from ingresos_sin_confirmar where nota = v_marca)
         or exists (select 1 from movimientos_stock where origen = 'COMPRA' and referencia_id = p_id::text and id_producto = r.id_producto) then
        v_st_ya := v_st_ya + 1;
        continue;
      end if;
      v_cant := r.cantidad * r.factor;
      if v_stk = 'suma' then
        perform ingresar_mercaderia(r.id_producto, v_cant, v_marca);
      else
        select * into prod from productos where id_producto = r.id_producto for update;
        v_nuevo := coalesce(prod.stock_actual, 0) - v_cant;
        update productos set stock_actual = v_nuevo, fecha_actualizacion = now() where id_producto = r.id_producto;
        insert into movimientos_stock (id_producto, tipo_movimiento, cantidad, stock_resultante, origen, referencia_id, usuario_responsable)
        values (r.id_producto, 'SALIDA', v_cant, v_nuevo, 'INGRESO', v_marca, v_user);
      end if;
      v_st_n := v_st_n + 1;
    end loop;
  end if;

  -- 3) Costo: X = importe / (1 − D%) / cantidad / factor (sin descuento, sin IVA, sin percepciones).
  --    D = Dto del renglón (se deriva del importe si no vino). Solo si sube.
  if v_cto = 'suma' and c.tipo_comprobante !~~* 'NOTA_%' then
    for r in
      select distinct on (i.id_producto) i.id_producto,
             costo_x_renglon(i.cantidad, i.precio_unitario, i.importe_total, i.descuento_pct, i.factor_unidad) as x_bruto,
             descuento_renglon(i.cantidad, i.precio_unitario, i.importe_total, i.descuento_pct) as d_pct
        from items_compra i
       where i.id_comprobante = p_id and i.id_producto is not null and i.cantidad > 0
         and i.importe_total > 0 and i.precio_unitario > 0 and i.importe_total / i.cantidad >= 5
         and coalesce(i.estado_coincidencia, '') not in ('IGNORAR', 'DESCARTADO')
         and not (i.id_producto = any(coalesce(p_sin_costo, '{}'::integer[])))
       order by i.id_producto, i.id_item desc
    loop
      continue when coalesce(r.x_bruto, 0) <= 0; -- bonificación: no pisa el costo
      select nullif(costo_base, 0) into v_ant from productos where id_producto = r.id_producto;
      if v_ant is null or r.x_bruto > v_ant then
        update productos
           set costo_base = r.x_bruto,
               descuento_pct = case when coalesce(r.d_pct, 0) > 0 and r.d_pct <= 40 then r.d_pct else descuento_pct end
         where id_producto = r.id_producto;
        perform recalcular_producto(r.id_producto);
        insert into historial_costos (id_producto, costo_anterior, costo_nuevo, origen_cambio, usuario_responsable)
        values (r.id_producto, coalesce(v_ant, 0), r.x_bruto, 'COMPRA ' || c.numero_comprobante, v_user);
        v_co_n := v_co_n + 1;
      elsif r.x_bruto < v_ant then
        v_bajas := v_bajas || jsonb_build_object('id_producto', r.id_producto, 'actual', v_ant, 'comprobante', r.x_bruto);
      end if;
    end loop;
    -- jsonb, no timestamp.
    update comprobantes_compra
       set confirmacion_costos = jsonb_build_object('aplicado', true, 'fecha', now(), 'usuario', v_user,
                                                    'productos', v_co_n, 'bajas', jsonb_array_length(v_bajas))
     where id_comprobante = p_id;
  end if;

  insert into auditoria (modulo, accion, descripcion, usuario_responsable, datos_anteriores, datos_nuevos)
  values ('COMPRAS', 'APROBAR_COMPROBANTE',
          'Comprobante ' || c.numero_comprobante || ' (id ' || p_id || ') aprobado (aprobar_comprobante)', v_user,
          jsonb_build_object('estado', c.estado),
          jsonb_build_object('estado', 'APROBADO', 'regla', v_regla, 'cta_cte', v_cta, 'stock', v_stk, 'costo', v_cto,
                             'stock_aplicados', v_st_n, 'stock_ya', v_st_ya, 'costos', v_co_n, 'bajas', jsonb_array_length(v_bajas)));

  return jsonb_build_object(
    'estado', 'APROBADO', 'aprobado', true, 'regla', v_regla,
    'accion_cta_cte', v_cta, 'accion_stock', v_stk, 'accion_costo', v_cto,
    'cta_cte', v_cc,
    'stock_aplicados', v_st_n, 'stock_ya_estaban', v_st_ya,
    'costos_aplicados', v_co_n, 'bajas', v_bajas);
end $function$;

-- ─────────────────────────────────────────────────────────────────────────────
-- 3) Vistas de costos: el comprobante se compara en X contra productos.costo_base
-- ─────────────────────────────────────────────────────────────────────────────
create or replace view public.v_costos_comprobante as
SELECT DISTINCT ON (i.id_producto)
    i.id_producto,
    p.nombre,
    pv.razon_social AS proveedor,
    c.numero_comprobante,
    c.fecha_comprobante,
    c.id_comprobante,
    i.id_item,
    costo_x_renglon(i.cantidad, i.precio_unitario, i.importe_total, i.descuento_pct, i.factor_unidad) AS costo_comprobante,
    COALESCE(p.costo_base, 0::numeric) AS costo_actual,
    -- D efectivo: el impreso o el derivado del importe (el mismo que se guarda en el producto).
    -- numeric(5,2) mantiene el tipo de columna de la vista actual (create or replace no lo puede cambiar).
    descuento_renglon(i.cantidad, i.precio_unitario, i.importe_total, i.descuento_pct)::numeric(5,2) AS descuento_pct,
    COALESCE(p.costo_base, 0::numeric) AS costo_base,
    -- Nombre histórico: ahora es el mismo X (antes era el precio bruto / factor).
    costo_x_renglon(i.cantidad, i.precio_unitario, i.importe_total, i.descuento_pct, i.factor_unidad) AS costo_comprobante_bruto,
    COALESCE(p.costo_base, 0::numeric) AS costo_actual_efectivo
FROM items_compra i
JOIN comprobantes_compra c USING (id_comprobante)
JOIN proveedores pv ON pv.id_proveedor = c.id_proveedor
JOIN productos p ON p.id_producto = i.id_producto
WHERE c.estado::text = 'APROBADO'::text
  AND i.id_producto IS NOT NULL
  AND i.cantidad > 0::numeric
  AND i.importe_total > 0::numeric
  AND c.tipo_comprobante::text !~~* 'NOTA_%'::text
  AND (i.importe_total / i.cantidad) >= 5::numeric
ORDER BY i.id_producto, c.fecha_comprobante DESC, i.id_item DESC;

create or replace view public.v_costos_bajaron with (security_invoker = true) as
with docs as (
  select id_producto, 'comprobante'::text as fuente, numero_comprobante::text as documento, proveedor::text as proveedor,
         fecha_comprobante as fecha, costo_comprobante as costo, descuento_pct
  from public.v_costos_comprobante
  union all
  ( select distinct on (h.id_producto) h.id_producto, 'lista'::text, (h.numero_documento)::text, (pv.razon_social)::text,
           h.fecha_documento, h.precio_unitario, h.descuento_pct
    from public.historial_costos_producto h join public.proveedores pv using (id_proveedor)
    where (h.tipo_fuente)::text = 'lista'::text
    order by h.id_producto, h.fecha_documento desc, h.id_historial desc)
  union all
  ( select distinct on (hc.id_producto) hc.id_producto, 'lista'::text, substr((hc.origen_cambio)::text, 7), null::text,
           (hc.fecha_registro)::date, hc.costo_nuevo, 0::numeric
    from public.historial_costos hc
    where (hc.origen_cambio)::text ~~ 'LISTA %'::text
      and not exists (select 1 from public.historial_costos_producto h2 where h2.id_producto = hc.id_producto and (h2.tipo_fuente)::text = 'lista'::text)
    order by hc.id_producto, hc.id_historial desc)
), ultimo as (
  select distinct on (docs.id_producto) docs.id_producto, docs.fuente, docs.documento, docs.proveedor, docs.fecha, docs.costo, docs.descuento_pct
  from docs
  order by docs.id_producto, docs.fecha desc, docs.fuente
)
select u.id_producto, u.fuente, u.documento, u.proveedor, u.fecha, round(u.costo, 2) as costo,
       x.actual::numeric(12,2) as costo_actual,
       round((((u.costo / x.actual) - (1)::numeric) * (100)::numeric), 1) as variacion_pct,
       u.descuento_pct
from ultimo u
-- El join a precios se mantiene para no cambiar el conjunto de filas de estas listas.
join public.precios pr using (id_producto)
join public.productos p using (id_producto)
cross join lateral (select coalesce(p.costo_base, 0::numeric)::numeric(12,2) as actual) x
where x.actual > 0::numeric and u.costo > 0::numeric and u.costo < (x.actual * 0.999)
  and not exists (select 1 from public.costos_baja_decision d
                  where d.id_producto = u.id_producto and d.fecha_fuente = u.fecha and d.costo_fuente = round(u.costo, 2));

create or replace view public.v_costos_subieron with (security_invoker = true) as
with docs as (
  select id_producto, 'comprobante'::text as fuente, numero_comprobante::text as documento, proveedor::text as proveedor,
         fecha_comprobante as fecha, costo_comprobante as costo, descuento_pct
  from public.v_costos_comprobante
  union all
  ( select distinct on (h.id_producto) h.id_producto, 'lista'::text, (h.numero_documento)::text, (pv.razon_social)::text,
           h.fecha_documento, h.precio_unitario, h.descuento_pct
    from public.historial_costos_producto h join public.proveedores pv using (id_proveedor)
    where (h.tipo_fuente)::text = 'lista'::text
    order by h.id_producto, h.fecha_documento desc, h.id_historial desc)
), ultimo as (
  select distinct on (docs.id_producto) docs.id_producto, docs.fuente, docs.documento, docs.proveedor, docs.fecha, docs.costo, docs.descuento_pct
  from docs
  order by docs.id_producto, docs.fecha desc, docs.fuente
)
select u.id_producto, u.fuente, u.documento, u.proveedor, u.fecha, round(u.costo, 2) as costo,
       x.actual::numeric(12,2) as costo_actual,
       round((((u.costo / x.actual) - (1)::numeric) * (100)::numeric), 1) as variacion_pct,
       u.descuento_pct
from ultimo u
join public.precios pr using (id_producto)
join public.productos p using (id_producto)
cross join lateral (select coalesce(p.costo_base, 0::numeric)::numeric(12,2) as actual) x
where x.actual > 0::numeric and u.costo > (x.actual * 1.001)
  and not exists (select 1 from public.costos_baja_decision d
                  where d.id_producto = u.id_producto and d.fecha_fuente = u.fecha and d.costo_fuente = round(u.costo, 2));

-- ─────────────────────────────────────────────────────────────────────────────
-- 4) Aplicar costos (pantalla vieja de costos): X contra costo_base, solo si sube
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.aplicar_costos_comprobantes(p_productos integer[])
returns integer
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  r record;
  v_user text;
  v_n int := 0;
  v_ant numeric;
begin
  if not (public.es_admin() or public.tiene_permiso('productos.costos')) then raise exception 'No autorizado'; end if;
  select coalesce(nombre, auth.uid()::text) into v_user from perfiles where id = auth.uid();
  for r in
    select v.*
      from public.v_costos_comprobante v
     where v.id_producto = any(p_productos)
  loop
    continue when coalesce(r.costo_comprobante, 0) <= 0;
    select nullif(costo_base, 0) into v_ant from productos where id_producto = r.id_producto;
    if coalesce(v_ant, 0) = 0 or r.costo_comprobante > v_ant then
      update productos
         set costo_base = r.costo_comprobante,
             descuento_pct = case when coalesce(r.descuento_pct, 0) > 0 and coalesce(r.descuento_pct, 0) <= 40 then r.descuento_pct else descuento_pct end
       where id_producto = r.id_producto;
      perform recalcular_producto(r.id_producto);
      insert into historial_costos (id_producto, costo_anterior, costo_nuevo, origen_cambio, usuario_responsable)
        values (r.id_producto, coalesce(v_ant, 0), r.costo_comprobante, 'COMPRA ' || r.numero_comprobante, v_user);
      v_n := v_n + 1;
    end if; -- igual o menor: si baja, se confirma desde v_costos_bajaron
  end loop;
  return v_n;
end $function$;

-- Refresca la caché de esquema de PostgREST.
notify pgrst, 'reload schema';
