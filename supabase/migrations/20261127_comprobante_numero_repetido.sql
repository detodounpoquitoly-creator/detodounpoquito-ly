-- No permitir la misma factura dos veces aunque el número esté escrito distinto
-- ("0004-00057406", "0004 00057406", "4-57406", "000400057406").
-- No modifica filas: los repetidos que ya existen quedan como están y solo se controla de acá en adelante.

create or replace function public.numero_comprobante_clave(p_numero text)
returns text language sql immutable as $$
  with grupos as (
    -- Sin separador y con 12 o 13 dígitos: punto de venta + 8 dígitos.
    select regexp_split_to_array(
             regexp_replace(btrim(regexp_replace(coalesce(p_numero, ''), '[^0-9]+', ' ', 'g')),
                            '^([0-9]{4,5})([0-9]{8})$', '\1 \2'), ' ') as g
  )
  select case
    when coalesce(p_numero, '') ilike 'BORRADOR-%' or coalesce(p_numero, '') !~ '[0-9]' then null
    else (select string_agg(coalesce(nullif(ltrim(x, '0'), ''), '0'), '-' order by n)
            from unnest(grupos.g) with ordinality as u(x, n))
  end
  from grupos
$$;

create or replace function public.evitar_comprobante_repetido()
returns trigger language plpgsql set search_path to 'public' as $$
declare
  v_clave text := numero_comprobante_clave(new.numero_comprobante);
  v_otro record;
begin
  if v_clave is null then return new; end if;
  -- En una modificación solo se controla si cambia el número, el proveedor o el tipo, o si pasa a APROBADO.
  if tg_op = 'UPDATE'
     and new.id_proveedor is not distinct from old.id_proveedor
     and new.tipo_comprobante is not distinct from old.tipo_comprobante
     and numero_comprobante_clave(new.numero_comprobante) is not distinct from numero_comprobante_clave(old.numero_comprobante)
     and not (new.estado = 'APROBADO' and old.estado is distinct from 'APROBADO') then
    return new;
  end if;
  -- Evita que dos cargas simultáneas pasen el control a la vez.
  perform pg_advisory_xact_lock(hashtextextended(new.id_proveedor::text || '|' || new.tipo_comprobante || '|' || v_clave, 0));
  select id_comprobante, numero_comprobante, estado into v_otro
    from comprobantes_compra
   where id_proveedor = new.id_proveedor and tipo_comprobante = new.tipo_comprobante
     and id_comprobante is distinct from new.id_comprobante
     and numero_comprobante_clave(numero_comprobante) = v_clave
   order by id_comprobante limit 1;
  if found then
    raise exception 'Esta factura ya está cargada: % (comprobante %, estado %). No se puede cargar dos veces.',
      v_otro.numero_comprobante, v_otro.id_comprobante, v_otro.estado using errcode = 'P0001';
  end if;
  return new;
end $$;

drop trigger if exists trg_comprobante_repetido on public.comprobantes_compra;
create trigger trg_comprobante_repetido
  before insert or update of numero_comprobante, id_proveedor, tipo_comprobante, estado
  on public.comprobantes_compra for each row execute function public.evitar_comprobante_repetido();
