-- Fechas en hora de Argentina en _reposiciones_base (última compra y alta de la mascota).
-- Antes se calculaban en UTC: después de las 21:00 la fecha podía correrse un día.
-- Ya aplicada en producción (dmnqrjuhqeranentmnsb) con el nombre crecimiento_fechas_argentina.
create or replace function public._reposiciones_base()
returns table (id_mascota integer, mascota text, especie text, id_producto integer, producto text, ultima_compra date,
               fecha_estimada date, dias_restantes integer, user_id uuid, cliente text, telefono text, ultimo_aviso date)
language sql stable security definer set search_path to 'public' as $$
  select m.id_mascota, m.nombre, m.especie, m.id_producto, p.nombre::text, uc.f, uc.f + m.dias_duracion,
         (uc.f + m.dias_duracion) - (now() at time zone 'America/Argentina/Buenos_Aires')::date,
         m.user_id, coalesce(c.nombre, pf.nombre)::text, coalesce(c.telefono, pf.telefono)::text, m.ultimo_aviso
  from mascotas_cliente m
  join productos p on p.id_producto = m.id_producto
  left join clientes c on c.user_id = m.user_id
  left join perfiles pf on pf.id = m.user_id
  cross join lateral (
    select coalesce((select max((v.fecha_venta at time zone 'UTC' at time zone 'America/Argentina/Buenos_Aires')::date)
                     from ventas v join items_venta i on i.id_venta = v.id_venta
                     where v.id_cliente = c.id_cliente and i.id_producto = m.id_producto and v.estado <> 'ANULADA'),
                    (m.creado_en at time zone 'America/Argentina/Buenos_Aires')::date) as f
  ) uc
$$;
