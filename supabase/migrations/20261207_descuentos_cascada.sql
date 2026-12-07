-- 20261207_descuentos_cascada.sql
-- Regla única de costos (factura Nestlé 07/12/2026): hasta 3 descuentos en cadena e impuestos sobre COSTO-03.
--   COSTO-01 = X (costo base limpio: sin descuentos, sin IVA, sin P.IIBB, sin P.IVA)
--   D-01 y D-02 se calculan sobre COSTO-01  → COSTO-02 = COSTO-01 − D1 − D2
--   D-03 (promo ocasional) sobre COSTO-02   → COSTO-03 = COSTO-02 − D3
--   IVA / P.IIBB / P.IVA sobre COSTO-03     → Total Y = COSTO-03 + impuestos
-- Es la misma fórmula de lib/calculos-costos.ts (calcular()).
-- Cambia dónde se calculan los impuestos: ahora sobre el costo YA descontado (antes se calculaban sobre X).
-- No toca costos guardados: se aplica cuando se recalcula un producto.
-- Se puede correr más de una vez.

-- ─────────────────────────────────────────────────────────────────────────────
-- 1) Columnas de los descuentos 02 y 03
-- ─────────────────────────────────────────────────────────────────────────────
alter table items_compra add column if not exists descuento_02_pct numeric default 0;
alter table items_compra add column if not exists descuento_03_pct numeric default 0;
alter table productos   add column if not exists descuento_02_pct numeric default 0;
alter table productos   add column if not exists descuento_03_pct numeric default 0;

comment on column items_compra.descuento_02_pct is 'Segundo descuento del renglón (sobre COSTO-01, igual que descuento_pct)';
comment on column items_compra.descuento_03_pct is 'Tercer descuento del renglón (promo ocasional, sobre COSTO-02)';
comment on column productos.descuento_02_pct is 'Segundo descuento del proveedor (sobre el costo base)';
comment on column productos.descuento_03_pct is 'Tercer descuento ocasional (promo, sobre el costo ya descontado)';

-- ─────────────────────────────────────────────────────────────────────────────
-- 2) recalcular_producto: Total Y con la cadena completa
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.recalcular_producto(p_id integer)
returns numeric
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  p      record;
  v_x    numeric;
  v_c02  numeric;
  v_c03  numeric;
  v_y    numeric;
  v_m    numeric;
  v_cat  text;
  v_pres text;
  v_iva  numeric;
  v_pub  numeric;
  v_rev  numeric;
  h      record;
  v_c    numeric;
  v_mh   numeric;
  v_ph   numeric;
  v_rh   numeric;
begin
  select * into p from productos where id_producto = p_id;
  if not found then return null; end if;

  v_x   := coalesce(p.costo_base, 0);
  v_cat := norm_cat(p.categoria);
  if v_x <= 0 then return 0; end if;

  if p.id_producto_padre is not null then
    -- Hijo: su Total ya viene prorrateado del padre (Y padre / contenido × fracción).
    v_y := round(v_x, 2);
  else
    v_iva := coalesce(p.iva_pct, case when p.tiene_iva then 21 else 0 end);
    -- COSTO-02 = X − D1 − D2 (los dos sobre X)
    v_c02 := round(v_x * (1 - coalesce(p.descuento_pct, 0) / 100
                             - coalesce(p.descuento_02_pct, 0) / 100), 2);
    -- COSTO-03 = COSTO-02 − D3
    v_c03 := round(v_c02 * (1 - coalesce(p.descuento_03_pct, 0) / 100), 2);
    -- Impuestos sobre COSTO-03
    v_y   := round(v_c03 * (1 + v_iva / 100
                              + coalesce(p.percepcion_pct, 0) / 100
                              + coalesce(p.retencion_pct, 0) / 100), 2);
  end if;
  if v_y <= 0 then return 0; end if;

  -- Margen: entero -> fila "No"; fraccionado -> x<cantidad> y, si no existe, su tipo.
  v_m := null;
  if coalesce(p.es_fraccion, false) then
    if p.cantidad_fraccion is not null and p.cantidad_fraccion > 0 then
      v_pres := 'x' || (p.cantidad_fraccion::text);
      select margen into v_m
        from margenes_categoria
       where norm_cat(categoria) = v_cat
         and lower(trim(presentacion)) = lower(v_pres)
       limit 1;
    end if;
    if v_m is null and nullif(trim(coalesce(p.tipo_fraccion, '')), '') is not null then
      select margen into v_m
        from margenes_categoria
       where norm_cat(categoria) = v_cat
         and lower(trim(presentacion)) = lower(trim(p.tipo_fraccion))
       limit 1;
    end if;
  else
    select margen into v_m
      from margenes_categoria
     where norm_cat(categoria) = v_cat and presentacion = 'No'
     limit 1;
  end if;

  if v_m is not null then
    v_pub := ceil(round(v_y * (1 + v_m / 100), 6) / 100) * 100;
    v_rev := ceil(round(v_pub * (case when v_cat = 'articulo' then 87 else 93 end) / 100, 6) / 100) * 100;
    update precios
       set costo_unitario = v_y, precio_publico = v_pub, precio_reventa = v_rev, fecha_actualizacion = now()
     where id_producto = p_id;
    if not found then
      insert into precios (id_producto, costo_unitario, precio_publico, precio_reventa)
      values (p_id, v_y, v_pub, v_rev);
    end if;
  else
    update precios set costo_unitario = v_y, fecha_actualizacion = now() where id_producto = p_id;
    if not found then
      insert into precios (id_producto, costo_unitario) values (p_id, v_y);
    end if;
  end if;

  -- Hijos fraccionados: Total del padre / contenido × fracción; precio con el margen del hijo.
  if p.cantidad_fraccion is not null and p.cantidad_fraccion > 0 then
    for h in
      select id_producto, categoria, tipo_fraccion, cantidad_fraccion
        from productos
       where id_producto_padre = p_id
    loop
      if coalesce(h.cantidad_fraccion, 0) > 0 then
        v_c := round(v_y / p.cantidad_fraccion * h.cantidad_fraccion, 2);
        update productos set costo_base = v_c where id_producto = h.id_producto;

        v_mh := null;
        v_pres := 'x' || (h.cantidad_fraccion::text);
        select margen into v_mh
          from margenes_categoria
         where norm_cat(categoria) = norm_cat(h.categoria)
           and lower(trim(presentacion)) = lower(v_pres)
         limit 1;
        if v_mh is null and nullif(trim(coalesce(h.tipo_fraccion, '')), '') is not null then
          select margen into v_mh
            from margenes_categoria
           where norm_cat(categoria) = norm_cat(h.categoria)
             and lower(trim(presentacion)) = lower(trim(h.tipo_fraccion))
           limit 1;
        end if;

        if v_mh is not null then
          v_ph := ceil(round(v_c * (1 + v_mh / 100), 6) / 100) * 100;
          v_rh := ceil(round(v_ph * (case when norm_cat(h.categoria) = 'articulo' then 87 else 93 end) / 100, 6) / 100) * 100;
          update precios
             set costo_unitario = v_c, precio_publico = v_ph, precio_reventa = v_rh, fecha_actualizacion = now()
           where id_producto = h.id_producto;
          if not found then
            insert into precios (id_producto, costo_unitario, precio_publico, precio_reventa)
            values (h.id_producto, v_c, v_ph, v_rh);
          end if;
        else
          update precios set costo_unitario = v_c, fecha_actualizacion = now() where id_producto = h.id_producto;
        end if;
      end if;
    end loop;
  end if;

  return v_y;
end $function$;

-- ─────────────────────────────────────────────────────────────────────────────
-- 3) aprobar_comprobante: al aplicar costo guarda los 3 descuentos del renglón
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.aprobar_comprobante(p_id integer, p_aprobar boolean, p_nota text default null, p_sin_costo integer[] default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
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

  -- 2) Stock por ítem, con la marca comprobante:<id>:item:<id> para no aplicarlo dos veces.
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

  -- 3) Costo: X = precio del renglón / factor (sin descuento, sin IVA, sin percepciones) + los 3 descuentos. Solo si sube.
  if v_cto = 'suma' and c.tipo_comprobante !~~* 'NOTA_%' then
    for r in
      select distinct on (i.id_producto) i.id_producto,
             round(i.precio_unitario / coalesce(nullif(i.factor_unidad, 0), 1), 2) as x_bruto,
             -- D-01: el impreso. Sin D-02/D-03, si no hay Dto impreso se deriva del importe (comportamiento de siempre).
             case when coalesce(i.descuento_02_pct, 0) > 0 or coalesce(i.descuento_03_pct, 0) > 0
                  then coalesce(i.descuento_pct, 0)
                  else round((1 - i.importe_total / nullif(i.precio_unitario * i.cantidad, 0)) * 100, 2) end as d_pct,
             coalesce(i.descuento_02_pct, 0) as d2_pct,
             coalesce(i.descuento_03_pct, 0) as d3_pct
        from items_compra i
       where i.id_comprobante = p_id and i.id_producto is not null and i.cantidad > 0
         and i.importe_total > 0 and i.precio_unitario > 0 and i.importe_total / i.cantidad >= 5
         and coalesce(i.estado_coincidencia, '') not in ('IGNORAR', 'DESCARTADO')
         and not (i.id_producto = any(coalesce(p_sin_costo, '{}'::integer[])))
       order by i.id_producto, i.id_item desc
    loop
      select nullif(costo_base, 0) into v_ant from productos where id_producto = r.id_producto;
      if v_ant is null or r.x_bruto > v_ant then
        update productos
           set costo_base = r.x_bruto,
               descuento_pct    = case when coalesce(r.d_pct, 0)  > 0 and r.d_pct  <= 40 then r.d_pct  else descuento_pct end,
               descuento_02_pct = case when coalesce(r.d2_pct, 0) > 0 and r.d2_pct <= 40 then r.d2_pct else 0 end,
               descuento_03_pct = case when coalesce(r.d3_pct, 0) > 0 and r.d3_pct <= 40 then r.d3_pct else 0 end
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
end $$;

revoke all on function public.aprobar_comprobante(integer, boolean, text, integer[]) from public, anon;
grant execute on function public.aprobar_comprobante(integer, boolean, text, integer[]) to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────
-- 4) aplicar_costos_comprobantes (pantalla vieja de costos): mismos 3 descuentos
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
    select v.*, coalesce(i.descuento_02_pct, 0) as d2_pct, coalesce(i.descuento_03_pct, 0) as d3_pct
      from public.v_costos_comprobante v
      join public.items_compra i on i.id_item = v.id_item
     where v.id_producto = any(p_productos)
  loop
    continue when coalesce(r.costo_comprobante, 0) <= 0;
    select nullif(costo_base, 0) into v_ant from productos where id_producto = r.id_producto;
    if coalesce(v_ant, 0) = 0 or r.costo_comprobante > v_ant then
      update productos
         set costo_base = r.costo_comprobante,
             descuento_pct    = case when coalesce(r.descuento_pct, 0) > 0 and coalesce(r.descuento_pct, 0) <= 40 then r.descuento_pct else descuento_pct end,
             descuento_02_pct = case when r.d2_pct > 0 and r.d2_pct <= 40 then r.d2_pct else 0 end,
             descuento_03_pct = case when r.d3_pct > 0 and r.d3_pct <= 40 then r.d3_pct else 0 end
       where id_producto = r.id_producto;
      perform recalcular_producto(r.id_producto);
      insert into historial_costos (id_producto, costo_anterior, costo_nuevo, origen_cambio, usuario_responsable)
        values (r.id_producto, coalesce(v_ant, 0), r.costo_comprobante, 'COMPRA ' || r.numero_comprobante, v_user);
      v_n := v_n + 1;
    end if; -- igual o menor: si baja, se confirma desde v_costos_bajaron
  end loop;
  return v_n;
end $function$;

notify pgrst, 'reload schema';
