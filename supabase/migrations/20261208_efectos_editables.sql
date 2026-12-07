-- 20261208_efectos_editables.sql
-- Efectos editables por comprobante: aprobar_comprobante acepta p_cta / p_stock / p_costo.
--   p_cta   = 'suma' | 'resta' | 'sin_accion'   (NULL = usar regla_impacto_proveedor)
--   p_stock = 'suma' | 'resta' | 'sin_accion'   (NULL = usar regla_impacto_proveedor)
--   p_costo = 'suma' | 'sin_accion'             (NULL = usar regla_impacto_proveedor)
-- La pantalla precarga los efectos desde la regla del proveedor + tipo y permite cambiarlos antes de aprobar.
-- El signo (suma/resta) lo calcula la web a partir de la regla; sin regla usa el criterio de siempre
-- (comprobante: suma; nota de crédito o recibo: resta). La función no re-deriva el signo: aplica lo que recibe
-- de la regla o el override.
--
-- Se puede correr más de una vez. OJO: al cambiar la firma hay que borrar la anterior para que PostgREST
-- no quede con dos candidatas ("Could not choose the best candidate function").

-- 1) Quitar la firma vieja (4 parámetros) y crear la nueva (7 parámetros, los últimos 3 opcionales).
drop function if exists public.aprobar_comprobante(integer, boolean, text, integer[]);

create or replace function public.aprobar_comprobante(
  p_id integer,
  p_aprobar boolean,
  p_nota text default null,
  p_sin_costo integer[] default null,
  p_cta text default null,
  p_stock text default null,
  p_costo text default null
)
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

  -- Regla proveedor + tipo: valor por defecto de los efectos.
  select accion_cta_cte, accion_stock, accion_costo into v_cta, v_stk, v_cto
    from regla_impacto_proveedor where id_proveedor = c.id_proveedor and tipo_comprobante = c.tipo_comprobante;
  v_regla := found;
  if not v_regla then v_cta := 'sin_accion'; v_stk := 'sin_accion'; v_cto := 'sin_accion'; end if;

  -- Override por comprobante (la pantalla puede destildar o tildar cada efecto).
  if p_cta is not null then
    if p_cta not in ('suma', 'resta', 'sin_accion') then raise exception 'Acción de cuenta corriente inválida: %', p_cta; end if;
    v_cta := p_cta;
  end if;
  if p_stock is not null then
    if p_stock not in ('suma', 'resta', 'sin_accion') then raise exception 'Acción de stock inválida: %', p_stock; end if;
    v_stk := p_stock;
  end if;
  if p_costo is not null then
    if p_costo not in ('suma', 'sin_accion') then raise exception 'Acción de costo inválida: %', p_costo; end if;
    v_cto := p_costo;
  end if;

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
                             'manual', (p_cta is not null or p_stock is not null or p_costo is not null),
                             'stock_aplicados', v_st_n, 'stock_ya', v_st_ya, 'costos', v_co_n, 'bajas', jsonb_array_length(v_bajas)));

  return jsonb_build_object(
    'estado', 'APROBADO', 'aprobado', true, 'regla', v_regla,
    'accion_cta_cte', v_cta, 'accion_stock', v_stk, 'accion_costo', v_cto,
    'cta_cte', v_cc,
    'stock_aplicados', v_st_n, 'stock_ya_estaban', v_st_ya,
    'costos_aplicados', v_co_n, 'bajas', v_bajas);
end $$;

revoke all on function public.aprobar_comprobante(integer, boolean, text, integer[], text, text, text) from public, anon;
grant execute on function public.aprobar_comprobante(integer, boolean, text, integer[], text, text, text) to authenticated, service_role;

notify pgrst, 'reload schema';
