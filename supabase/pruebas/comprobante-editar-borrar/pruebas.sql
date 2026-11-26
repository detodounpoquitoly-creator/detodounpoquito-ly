-- Escenarios de 20261126_comprobante_editar_borrar.sql. SÓLO en el cluster descartable de run.sh.
-- Cada escenario es una función zz.eNN(vuelta) y se corre DOS veces (vuelta 1 y 2) sobre datos propios.
\set ON_ERROR_STOP on
do $$ begin
  if current_setting('cluster_name') <> 'zz_prueba' then raise exception 'ABORTADO: no es el cluster de prueba'; end if;
end $$;
set client_min_messages = warning;

create schema zz;
grant usage on schema zz to anon, authenticated, service_role;
create table zz.conteo (n int not null);
insert into zz.conteo values (0);

insert into auth.users (id) values ('00000000-0000-0000-0000-00000000000a'), ('00000000-0000-0000-0000-00000000000b');
insert into perfiles (id, nombre, rol) values
  ('00000000-0000-0000-0000-00000000000a', 'ZZ-PRUEBA admin', 'administrador'),
  ('00000000-0000-0000-0000-00000000000b', 'ZZ-PRUEBA vendedor', 'vendedor')
  on conflict (id) do update set rol = excluded.rol, nombre = excluded.nombre;
set zz.uid = '00000000-0000-0000-0000-00000000000a';

-- ---------------------------------------------------------------- utilidades
create function zz.ok(c boolean, msg text) returns void language plpgsql as $$
begin
  if c is not true then raise exception 'ASSERT FALLÓ: %', msg; end if;
  update zz.conteo set n = n + 1;
end $$;
create function zz.igual(a anyelement, b anyelement, msg text) returns void language plpgsql as $$
begin
  perform zz.ok(a is not distinct from b, msg || format(' (obtenido %s, esperado %s)', a, b));
end $$;
-- Foto de todo lo que las funciones pueden escribir.
create function zz.foto() returns text language sql as $$
  select md5(concat_ws('|',
    (select string_agg(t::text, ';' order by t.id_cuenta) from cuentas_proveedor t),
    (select string_agg(t::text, ';' order by t.id_movimiento_cc) from movimientos_cuenta_proveedor t),
    (select string_agg(t::text, ';' order by t.id_movimiento) from movimientos_stock t),
    (select string_agg(t::text, ';' order by t.id) from ingresos_sin_confirmar t),
    (select string_agg(t::text, ';' order by t.id_producto) from productos t),
    (select string_agg(t::text, ';' order by t.id_comprobante) from comprobantes_compra t),
    (select string_agg(t::text, ';' order by t.id_item) from items_compra t),
    (select string_agg(t::text, ';' order by t.id_auditoria) from auditoria t),
    (select string_agg(t::text, ';' order by t.id_archivo_drive) from archivos_procesados t),
    (select string_agg(t::text, ';' order by t.id) from avisos t)))
$$;
-- Debe fallar con ese mensaje y no dejar ningún cambio.
create function zz.falla(q text, patron text, msg text) returns void language plpgsql as $$
declare antes text := zz.foto(); err text;
begin
  begin
    execute q;
  exception when others then err := sqlerrm;
  end;
  perform zz.ok(err is not null, msg || ': tenía que fallar y no falló');
  perform zz.ok(err ilike '%' || patron || '%', msg || ': error inesperado -> ' || err);
  perform zz.igual(zz.foto(), antes, msg || ': no revirtió todo');
end $$;
-- Como en producción: editar con la sesión (rol authenticated); borrar y previa con la clave de servicio.
create function zz.editar(p int, cab jsonb, it jsonb default '[]') returns jsonb language plpgsql as $$
declare r jsonb;
begin
  perform set_config('role', 'authenticated', true);
  r := public.editar_comprobante_aprobado(p, cab, it);
  perform set_config('role', 'none', true);
  return r;
end $$;
create function zz.borrar(p int) returns text language plpgsql as $$
declare r text;
begin
  perform set_config('role', 'service_role', true);
  r := public.borrar_comprobante(p, 'ZZ-PRUEBA');
  perform set_config('role', 'none', true);
  return r;
end $$;
create function zz.previa(p int) returns jsonb language plpgsql as $$
declare r jsonb;
begin
  perform set_config('role', 'service_role', true);
  r := public.borrar_comprobante_previa(p);
  perform set_config('role', 'none', true);
  return r;
end $$;
create function zz.prov(nombre text, saldo numeric default 1000) returns int language plpgsql as $$
declare v int;
begin
  insert into proveedores (razon_social) values ('ZZ-PRUEBA ' || nombre) returning id_proveedor into v;
  insert into cuentas_proveedor (id_proveedor, saldo_deuda) values (v, saldo);
  return v;
end $$;
create function zz.producto(nombre text, stock numeric default 10, confirmado boolean default true, fraccion boolean default false)
returns int language plpgsql as $$
declare v int;
begin
  insert into productos (codigo_interno, nombre, categoria, stock_actual, stock_confirmado_at, es_fraccion)
  values ('ZZ-' || nombre, 'ZZ-PRUEBA ' || nombre, 'ZZ', stock, case when confirmado then now() - interval '1 day' end, fraccion)
  returning id_producto into v;
  return v;
end $$;
create function zz.renglon(c int, prod int, cant numeric, precio numeric default 50, factor numeric default 1) returns int language plpgsql as $$
declare v int;
begin
  insert into items_compra (id_comprobante, id_producto, descripcion_original, cantidad, precio_unitario, importe_total, factor_unidad, estado_coincidencia)
  values (c, prod, 'ZZ-PRUEBA renglón', cant, precio, cant * precio, factor, case when prod is null then 'PENDIENTE' else 'COINCIDENCIA' end)
  returning id_item into v;
  return v;
end $$;
create function zz.borrador(prov int, tipo text, num text, total numeric) returns int language plpgsql as $$
declare v int;
begin
  insert into comprobantes_compra (id_proveedor, tipo_comprobante, numero_comprobante, fecha_comprobante, subtotal, total_comprobante, estado, usuario_responsable)
  values (prov, tipo, num, date '2026-11-01', total, total, 'CARGADO', 'ZZ-PRUEBA') returning id_comprobante into v;
  return v;
end $$;
-- Cadena real: resolver_comprobante -> aplicar_cta_cte -> ingresar_mercaderia con la marca por renglón.
create function zz.aprobar(c int, cta boolean default true, stock boolean default true) returns void language plpgsql as $$
declare r record;
begin
  perform resolver_comprobante(c, 'APROBAR', null, cta, stock, false);
  if cta then perform aplicar_cta_cte(false, c); end if;
  if stock then
    for r in select * from items_compra where id_comprobante = c and id_producto is not null order by id_item loop
      perform ingresar_mercaderia(r.id_producto, r.cantidad * r.factor_unidad, 'comprobante:' || c || ':item:' || r.id_item);
    end loop;
  end if;
end $$;
create function zz.deuda(prov int) returns numeric language sql as $$ select saldo_deuda from cuentas_proveedor where id_proveedor = prov $$;
create function zz.stock(prod int) returns numeric language sql as $$ select stock_actual from productos where id_producto = prod $$;
create function zz.movs(prov int, num text) returns bigint language sql as
  $$ select count(*) from movimientos_cuenta_proveedor where id_proveedor = prov and referencia_id = num $$;
-- Ensucia saldo_resultante: si alguna función nueva lo usara para la deuda, los asserts exactos fallarían.
create function zz.ensuciar(prov int) returns void language sql as
  $$ update movimientos_cuenta_proveedor set saldo_resultante = -987654.32 where id_proveedor = prov $$;

-- ---------------------------------------------------------------- E01 editar total de un aprobado
create function zz.e01(v int) returns void language plpgsql as $$
declare p int := zz.prov('e01-'||v); c int; n text := 'ZZ-E01-'||v; m int; despues int; flags text; a auditoria%rowtype;
begin
  c := zz.borrador(p, 'FACTURA_A', n, 121.10);
  perform zz.renglon(c, null, 1, 121.10);
  perform zz.aprobar(c, true, false);
  perform zz.igual(zz.deuda(p), 1121.10, 'e01 deuda tras aprobar');
  select id_movimiento_cc into m from movimientos_cuenta_proveedor where id_proveedor = p;
  insert into movimientos_cuenta_proveedor (id_proveedor, tipo, concepto, referencia_id, importe, saldo_resultante, usuario_responsable, fecha_operacion)
    values (p, 'DEBITO', 'Comprobante OTRO-'||v, 'OTRO-'||v, 1, 0, 'ZZ', current_date) returning id_movimiento_cc into despues;
  perform zz.ensuciar(p);
  select concat_ws(',', imputa_cta_cte, imputa_stock, imputa_costo, cta_cte_aplicada_at) into flags from comprobantes_compra where id_comprobante = c;
  perform zz.editar(c, '{"total_comprobante": 150.37, "descuento": 5}');
  perform zz.igual(zz.deuda(p), 1150.37, 'e01 deuda exacta al subir');
  perform zz.igual((select importe from movimientos_cuenta_proveedor where id_movimiento_cc = m), 150.37, 'e01 importe del movimiento');
  perform zz.igual(zz.movs(p, n), 1::bigint, 'e01 sigue habiendo un movimiento');
  perform zz.igual((select saldo_resultante from movimientos_cuenta_proveedor where id_movimiento_cc = despues), -987625.05, 'e01 posterior sólo corrido en +29,27');
  perform zz.igual((select concat_ws(',', imputa_cta_cte, imputa_stock, imputa_costo, cta_cte_aplicada_at) from comprobantes_compra where id_comprobante = c), flags, 'e01 efectos intactos');
  perform zz.igual((select descuento from comprobantes_compra where id_comprobante = c), 5::numeric, 'e01 descuento guardado');
  perform zz.igual((select usuario_modificacion from comprobantes_compra where id_comprobante = c), 'ZZ-PRUEBA admin', 'e01 usuario');
  select * into a from auditoria where accion = 'EDITAR_APROBADO' order by id_auditoria desc limit 1;
  perform zz.igual((a.datos_anteriores #>> '{comprobante,total_comprobante}')::numeric, 121.10, 'e01 auditoría antes');
  perform zz.igual((a.datos_nuevos #>> '{comprobante,total_comprobante}')::numeric, 150.37, 'e01 auditoría después');
  perform zz.igual((a.datos_nuevos #>> '{deuda,0,cambio}')::numeric, 29.27, 'e01 auditoría deuda');
  perform zz.editar(c, '{"total_comprobante": 0.01}');
  perform zz.igual(zz.deuda(p), 1000.01, 'e01 deuda exacta al bajar');
  -- Guardar sin cambios (pantalla completa) no toca la deuda ni el movimiento.
  perform zz.editar(c, jsonb_build_object('total_comprobante', 0.01, 'numero_comprobante', n, 'tipo_comprobante', 'FACTURA_A', 'id_proveedor', p),
    (select jsonb_agg(jsonb_build_object('id_item', id_item, 'cantidad', cantidad, 'precio_unitario', precio_unitario, 'importe_total', importe_total, 'descuento_pct', 0)) from items_compra where id_comprobante = c));
  perform zz.igual(zz.deuda(p), 1000.01, 'e01 guardar sin cambios');
  perform zz.borrar(c);
  perform zz.igual(zz.deuda(p), 1000::numeric, 'e01 borrar vuelve exacto');
end $$;

-- ---------------------------------------------------------------- E02 cambiar número (y fecha)
create function zz.e02(v int) returns void language plpgsql as $$
declare p int := zz.prov('e02-'||v); c int; n text := 'ZZ-E02-'||v; n2 text := 'ZZ-E02B-'||v; m movimientos_cuenta_proveedor%rowtype;
begin
  c := zz.borrador(p, 'FACTURA_A', n, 200); perform zz.aprobar(c, true, false);
  perform zz.ensuciar(p);
  perform zz.editar(c, jsonb_build_object('numero_comprobante', n2));
  perform zz.igual(zz.deuda(p), 1200::numeric, 'e02 número no cambia deuda');
  perform zz.igual(zz.movs(p, n), 0::bigint, 'e02 sin movimiento con número viejo');
  select * into m from movimientos_cuenta_proveedor where id_proveedor = p and referencia_id = n2;
  perform zz.igual(m.concepto::text, 'Comprobante ' || n2, 'e02 concepto renombrado');
  perform zz.igual(m.importe, 200::numeric, 'e02 importe');
  -- Cambiar sólo la fecha también tiene que llegar a la cuenta corriente.
  perform zz.editar(c, '{"fecha_comprobante": "2026-10-15"}');
  perform zz.igual((select fecha_operacion from movimientos_cuenta_proveedor where id_movimiento_cc = m.id_movimiento_cc), date '2026-10-15', 'e02 fecha del movimiento');
  perform zz.igual(zz.deuda(p), 1200::numeric, 'e02 fecha no cambia deuda');
  -- número con un pago a mano que ya lo cita: permitido, y el pago no se toca
  perform registrar_movimiento_proveedor(p, 'PAGO', 50, 'efectivo', current_date, 'ZZ-CITA-'||v);
  perform zz.editar(c, jsonb_build_object('numero_comprobante', 'ZZ-CITA-'||v));
  perform zz.borrar(c);
  perform zz.igual(zz.deuda(p), 950::numeric, 'e02 queda el pago');
  perform zz.igual(zz.movs(p, 'ZZ-CITA-'||v), 1::bigint, 'e02 pago conservado');
  -- número que ya tiene un movimiento propio en el proveedor: bloqueado
  c := zz.borrador(p, 'FACTURA_A', n||'-x', 10); perform zz.aprobar(c, true, false);
  insert into movimientos_cuenta_proveedor (id_proveedor, tipo, concepto, referencia_id, importe, saldo_resultante, usuario_responsable, fecha_operacion)
    values (p, 'DEBITO', 'Factura HIST-'||v, 'HIST-'||v, 7, 0, 'ZZ', current_date);
  perform zz.falla(format('select zz.editar(%s, %L)', c, jsonb_build_object('numero_comprobante', 'HIST-'||v)), 'ya tiene un movimiento', 'e02 destino ocupado');
end $$;

-- ---------------------------------------------------------------- E03 borrar aprobado con cuenta corriente
create function zz.e03(v int) returns void language plpgsql as $$
declare p int := zz.prov('e03-'||v); c int; n text := 'ZZ-E03-'||v; it int; pr jsonb; antes text; despues int; a auditoria%rowtype;
begin
  c := zz.borrador(p, 'FACTURA_A', n, 300); it := zz.renglon(c, null, 3, 100); perform zz.aprobar(c, true, false);
  perform registrar_movimiento_proveedor(p, 'PAGO', 120, 'transferencia', current_date, n);
  perform registrar_movimiento_proveedor(p, 'NOTA_CREDITO', 30, null, current_date, n, 'ZZ');
  select max(id_movimiento_cc) into despues from movimientos_cuenta_proveedor where id_proveedor = p;
  insert into archivos_procesados (id_archivo_drive, nombre, tipo_documento, estado, id_comprobante, id_movimiento_cc)
    values ('ZZ-E03-'||v, 'zz', 'factura', 'procesado', c, (select min(id_movimiento_cc) from movimientos_cuenta_proveedor where id_proveedor = p));
  insert into avisos (id_comprobante, mensaje) values (c, 'ZZ');
  perform zz.ensuciar(p);
  antes := zz.foto();
  pr := zz.previa(c);
  perform zz.igual(zz.foto(), antes, 'e03 la previa no escribe');
  perform zz.igual((pr->>'deuda_actual')::numeric, 1150::numeric, 'e03 previa actual');
  perform zz.igual((pr->>'deuda_final')::numeric, 850::numeric, 'e03 previa final');
  perform zz.igual((pr->>'pagos_conservados')::int, 2, 'e03 previa pagos');
  perform zz.ok(pr->>'bloqueo' is null and pr->>'aviso' is null, 'e03 sin bloqueo ni aviso: ' || pr::text);
  perform zz.igual(zz.borrar(c), 'ok', 'e03 borrar');
  perform zz.igual(zz.deuda(p), 850::numeric, 'e03 deuda exacta');
  perform zz.igual(zz.movs(p, n), 2::bigint, 'e03 quedan sólo pago y NC a mano');
  perform zz.igual((select saldo_resultante from movimientos_cuenta_proveedor where id_movimiento_cc = despues), -987954.32, 'e03 posterior corrido -300');
  perform zz.ok(not exists (select 1 from comprobantes_compra where id_comprobante = c), 'e03 sin cabecera');
  perform zz.ok(not exists (select 1 from items_compra where id_comprobante = c), 'e03 sin renglones');
  perform zz.ok(not exists (select 1 from avisos where id_comprobante = c), 'e03 sin avisos');
  perform zz.ok(exists (select 1 from archivos_procesados where id_archivo_drive = 'ZZ-E03-'||v and id_comprobante is null and id_movimiento_cc is null and estado = 'revision'), 'e03 archivo a revisión');
  select * into a from auditoria where accion = 'BORRAR' order by id_auditoria desc limit 1;
  perform zz.igual((a.datos_anteriores->>'id_comprobante')::int, c, 'e03 auditoría cabecera');
  perform zz.igual((a.datos_anteriores #>> '{items,0,id_item}')::int, it, 'e03 auditoría renglones');
  perform zz.igual((a.datos_nuevos->>'deuda_final')::numeric, 850::numeric, 'e03 auditoría deuda');
  perform zz.igual(a.usuario_responsable::text, 'ZZ-PRUEBA', 'e03 auditoría usuario');
end $$;

-- ---------------------------------------------------------------- E04 borrar con stock ingresado y en espera
create function zz.e04(v int) returns void language plpgsql as $$
declare p int := zz.prov('e04-'||v); c int; c2 int; a int; b int; i1 int; i2 int; i3 int; pr jsonb;
begin
  a := zz.producto('e04a-'||v, 10, true); b := zz.producto('e04b-'||v, 4, false);
  c := zz.borrador(p, 'FACTURA_A', 'ZZ-E04-'||v, 500);
  i1 := zz.renglon(c, a, 2, 50, 6); i2 := zz.renglon(c, a, 3); i3 := zz.renglon(c, b, 5);
  perform zz.aprobar(c, true, true);
  c2 := zz.borrador(p, 'FACTURA_A', 'ZZ-E04-otro-'||v, 80); perform zz.renglon(c2, a, 7); perform zz.renglon(c2, b, 1); perform zz.aprobar(c2, true, true);
  perform zz.igual(zz.stock(a), 32::numeric, 'e04 stock a tras ingresos');
  perform zz.igual(zz.stock(b), 4::numeric, 'e04 b sin confirmar no suma');
  perform zz.ok(exists (select 1 from movimientos_stock where referencia_id = 'comprobante:'||c||':item:'||i1 and cantidad = 12), 'e04 marca con factor');
  perform zz.ok(exists (select 1 from ingresos_sin_confirmar where nota = 'comprobante:'||c||':item:'||i3 and cantidad = 5), 'e04 en espera con marca');
  pr := zz.previa(c);
  perform zz.igual((pr->>'movimientos_stock')::int, 1, 'e04 previa 1 producto a revertir');
  perform zz.igual((pr->>'ingresos_en_espera')::int, 1, 'e04 previa 1 en espera');
  perform zz.borrar(c);
  perform zz.igual(zz.stock(a), 17::numeric, 'e04 a revierte 15 y conserva lo del otro');
  perform zz.igual(zz.stock(b), 4::numeric, 'e04 b intacto');
  perform zz.ok(exists (select 1 from movimientos_stock where id_producto = a and origen = 'REVERSA_COMPRA' and referencia_id = c::text and tipo_movimiento = 'SALIDA' and cantidad = 15 and stock_resultante = 17), 'e04 movimiento inverso');
  perform zz.ok(not exists (select 1 from ingresos_sin_confirmar where nota like 'comprobante:'||c||':item:%'), 'e04 espera propia quitada');
  perform zz.igual((select count(*) from ingresos_sin_confirmar where nota like 'comprobante:'||c2||':item:%'), 1::bigint, 'e04 espera del otro intacta');
  -- lo que estaba en espera, ya aplicado al stock, también se revierte
  update productos set stock_confirmado_at = now() - interval '1 day' where id_producto = b;
  perform aplicar_ingresos_pendientes();
  perform zz.igual(zz.stock(b), 5::numeric, 'e04 b aplicado');
  perform zz.borrar(c2);
  perform zz.igual(zz.stock(a), 10::numeric, 'e04 a vuelve al inicio');
  perform zz.igual(zz.stock(b), 4::numeric, 'e04 b vuelve al inicio');
  -- filas viejas origen COMPRA / referencia = id
  c := zz.borrador(p, 'FACTURA_A', 'ZZ-E04-viejo-'||v, 60); i1 := zz.renglon(c, a, 6); perform zz.aprobar(c, true, false);
  update productos set stock_actual = 16 where id_producto = a;
  insert into movimientos_stock (id_producto, tipo_movimiento, cantidad, stock_resultante, origen, referencia_id, usuario_responsable) values (a, 'ENTRADA', 6, 16, 'COMPRA', c::text, 'ZZ');
  insert into movimientos_stock (id_producto, tipo_movimiento, cantidad, stock_resultante, origen, referencia_id, usuario_responsable) values (a, 'SALIDA', 1, 15, 'ANULACION_PEDIDO', c::text, 'ZZ');
  perform zz.falla(format('select zz.editar(%s, %L, %L)', c, '{}', jsonb_build_array(jsonb_build_object('id_item', i1, 'cantidad', 7))), 'sin detalle por renglón', 'e04 viejo no se edita');
  perform zz.borrar(c);
  perform zz.igual(zz.stock(a), 10::numeric, 'e04 viejo revierte 6 e ignora otros orígenes');
end $$;

-- ---------------------------------------------------------------- E05 borrar borrador
create function zz.e05(v int) returns void language plpgsql as $$
declare p int := zz.prov('e05-'||v); c int; a int := zz.producto('e05-'||v); movs bigint;
begin
  c := zz.borrador(p, 'FACTURA_A', 'ZZ-E05-'||v, 90); perform zz.renglon(c, a, 3);
  select count(*) into movs from movimientos_stock;
  perform zz.ok(zz.previa(c)->>'aviso' is null, 'e05 sin aviso');
  perform zz.borrar(c);
  perform zz.igual(zz.deuda(p), 1000::numeric, 'e05 deuda intacta');
  perform zz.igual(zz.stock(a), 10::numeric, 'e05 stock intacto');
  perform zz.igual((select count(*) from movimientos_stock), movs, 'e05 sin movimientos de stock');
  perform zz.ok(not exists (select 1 from comprobantes_compra where id_comprobante = c), 'e05 borrado');
  -- borrador cuyo número coincide con un movimiento histórico: la previa tiene que avisar
  insert into movimientos_cuenta_proveedor (id_proveedor, tipo, concepto, referencia_id, importe, saldo_resultante, usuario_responsable, fecha_operacion)
    values (p, 'DEBITO', 'Factura ZZ-E05H-'||v, 'ZZ-E05H-'||v, 90, 0, 'ZZ', current_date);
  c := zz.borrador(p, 'FACTURA_A', 'ZZ-E05H-'||v, 90);
  perform zz.ok(zz.previa(c)->>'aviso' ilike '%no figura%', 'e05 aviso borrador con movimiento histórico: ' || zz.previa(c)::text);
  perform zz.falla(format('select zz.editar(%s, %L)', c, '{"total_comprobante": 1}'), 'no está aprobado', 'e05 editar borrador por esta vía');
end $$;

-- ---------------------------------------------------------------- E06 nota de crédito / E07 transferencia
create function zz.haber(v int, t text, tipo_mov text) returns void language plpgsql as $$
declare p int := zz.prov(t||'-'||v); c int; n text := 'ZZ-'||left(t,6)||'-'||v;
begin
  c := zz.borrador(p, t, n, 200); perform zz.aprobar(c, true, false);
  perform zz.igual(zz.deuda(p), 800::numeric, t||' aprobar resta');
  perform zz.igual((select m.tipo::text from movimientos_cuenta_proveedor m where m.id_proveedor = p), tipo_mov, t||' tipo de movimiento');
  perform zz.ensuciar(p);
  perform zz.editar(c, '{"total_comprobante": 250}');
  perform zz.igual(zz.deuda(p), 750::numeric, t||' editar mantiene signo');
  perform zz.editar(c, jsonb_build_object('numero_comprobante', n||'-b'));
  perform zz.igual(zz.deuda(p), 750::numeric, t||' número');
  perform zz.igual((zz.previa(c)->>'deuda_cambio')::numeric, 250::numeric, t||' previa sube');
  perform zz.borrar(c);
  perform zz.igual(zz.deuda(p), 1000::numeric, t||' borrar devuelve la deuda');
  perform zz.igual((select count(*) from movimientos_cuenta_proveedor m where m.id_proveedor = p), 0::bigint, t||' sin movimientos');
end $$;
create function zz.e06(v int) returns void language sql as $$ select zz.haber(v, 'NOTA_CREDITO_A', 'CREDITO') $$;
create function zz.e07(v int) returns void language sql as $$ select zz.haber(v, 'TRANSFERENCIA', 'PAGO') $$;

-- ---------------------------------------------------------------- E08 cambiar proveedor y tipo
create function zz.e08(v int) returns void language plpgsql as $$
declare p int := zz.prov('e08a-'||v); q int := zz.prov('e08b-'||v, 500); c int; n text := 'ZZ-E08-'||v; fl text;
begin
  c := zz.borrador(p, 'FACTURA_A', n, 100); perform zz.aprobar(c, true, false);
  select concat_ws(',', imputa_cta_cte, imputa_stock, imputa_costo) into fl from comprobantes_compra where id_comprobante = c;
  perform zz.ensuciar(p); perform zz.ensuciar(q);
  perform zz.editar(c, jsonb_build_object('id_proveedor', q, 'total_comprobante', 130));
  perform zz.igual(zz.deuda(p), 1000::numeric, 'e08 proveedor viejo');
  perform zz.igual(zz.deuda(q), 630::numeric, 'e08 proveedor nuevo');
  perform zz.igual(zz.movs(q, n), 1::bigint, 'e08 movimiento movido');
  perform zz.editar(c, '{"tipo_comprobante": "NOTA_CREDITO_A"}');
  perform zz.igual(zz.deuda(q), 370::numeric, 'e08 cambio de tipo invierte signo');
  perform zz.igual((select concat_ws(',', imputa_cta_cte, imputa_stock, imputa_costo) from comprobantes_compra where id_comprobante = c), fl, 'e08 el trigger no pisa efectos');
  perform zz.falla(format('select zz.editar(%s, %L)', c, '{"tipo_comprobante": "PRESUPUESTO"}'), 'no tiene acción', 'e08 tipo neutro');
  perform zz.falla(format('select zz.editar(%s, %L)', c, '{"id_proveedor": 999999}'), 'foreign key', 'e08 proveedor inexistente');
  perform zz.borrar(c);
  perform zz.igual(zz.deuda(q), 500::numeric, 'e08 borrar');
  perform zz.igual(zz.deuda(p), 1000::numeric, 'e08 viejo intacto');
end $$;

-- ---------------------------------------------------------------- E09 segundo borrado
create function zz.e09(v int) returns void language plpgsql as $$
declare p int := zz.prov('e09-'||v); c int; a int := zz.producto('e09-'||v);
begin
  c := zz.borrador(p, 'FACTURA_A', 'ZZ-E09-'||v, 100); perform zz.renglon(c, a, 2); perform zz.aprobar(c);
  perform zz.borrar(c);
  perform zz.falla(format('select zz.borrar(%s)', c), 'no existe', 'e09 segundo borrado');
  perform zz.falla(format('select zz.previa(%s)', c), 'no existe', 'e09 previa de borrado');
  perform zz.falla(format('select zz.editar(%s, %L)', c, '{}'), 'inexistente', 'e09 editar borrado');
  perform zz.igual(zz.deuda(p), 1000::numeric, 'e09 deuda');
  perform zz.igual(zz.stock(a), 10::numeric, 'e09 stock');
end $$;

-- ---------------------------------------------------------------- E10 editar cantidades con stock
create function zz.e10(v int) returns void language plpgsql as $$
declare p int := zz.prov('e10-'||v); c int; a int := zz.producto('e10a-'||v); b int := zz.producto('e10b-'||v, 4, false);
  d int := zz.producto('e10d-'||v); i1 int; i2 int; i3 int; i4 int;
  q text;
begin
  c := zz.borrador(p, 'FACTURA_A', 'ZZ-E10-'||v, 500);
  i1 := zz.renglon(c, a, 5); i2 := zz.renglon(c, a, 3); i3 := zz.renglon(c, b, 5); perform zz.aprobar(c);
  i4 := zz.renglon(c, null, 2);
  perform zz.editar(c, '{}', jsonb_build_array(jsonb_build_object('id_item', i1, 'cantidad', 8), jsonb_build_object('id_item', i2, 'cantidad', 1),
    jsonb_build_object('id_item', i3, 'cantidad', 2), jsonb_build_object('id_item', i4, 'cantidad', 9, 'id_producto', d)));
  perform zz.igual(zz.stock(a), 19::numeric, 'e10 a = 10 + 8 + 1');
  perform zz.igual(zz.stock(b), 4::numeric, 'e10 b sin tocar');
  perform zz.igual((select cantidad from ingresos_sin_confirmar where nota = 'comprobante:'||c||':item:'||i3), 2::numeric, 'e10 espera ajustada');
  perform zz.igual((select count(*) from movimientos_stock where origen = 'AJUSTE_COMPRA' and referencia_id like 'comprobante:'||c||':item:%'), 2::bigint, 'e10 dos ajustes');
  perform zz.igual(zz.stock(d), 10::numeric, 'e10 renglón sin stock no mueve stock');
  -- espera: un producto de unidad entera no puede quedar con fracción
  perform zz.falla(format('select zz.editar(%s, %L, %L)', c, '{}', jsonb_build_array(jsonb_build_object('id_item', i3, 'cantidad', 2.5))), 'unidad entera', 'e10 fracción en espera');
  perform zz.falla(format('select zz.editar(%s, %L, %L)', c, '{}', jsonb_build_array(jsonb_build_object('id_item', i1, 'cantidad', 8.5))), 'unidad entera', 'e10 fracción en stock');
  -- ATOMICIDAD: deuda y primer renglón ya aplicados cuando falla el segundo
  q := format('select zz.editar(%s, %L, %L)', c, '{"total_comprobante": 900}',
        jsonb_build_array(jsonb_build_object('id_item', i1, 'cantidad', 20), jsonb_build_object('id_item', i2, 'id_producto', d)));
  perform zz.falla(q, 'no se puede cambiar el producto', 'e10 atomicidad cambio de producto');
  q := format('select zz.editar(%s, %L, %L)', c, '{"total_comprobante": 900}',
        jsonb_build_array(jsonb_build_object('id_item', i1, 'cantidad', 20), jsonb_build_object('id_item', i2, 'cantidad', -1)));
  perform zz.falla(q, 'inválidos', 'e10 atomicidad cantidad negativa');
  q := format('select zz.editar(%s, %L, %L)', c, '{"total_comprobante": 900}',
        jsonb_build_array(jsonb_build_object('id_item', i1, 'cantidad', 20), jsonb_build_object('id_item', 999999, 'cantidad', 1)));
  perform zz.falla(q, 'no es de este comprobante', 'e10 atomicidad renglón ajeno');
  -- conteo posterior
  perform confirmar_stock_real(a, 19, 'ZZ');
  perform zz.falla(format('select zz.editar(%s, %L, %L)', c, '{"total_comprobante": 900}', jsonb_build_array(jsonb_build_object('id_item', i1, 'cantidad', 9))), 'contó a mano', 'e10 conteo posterior');
  perform zz.ok((zz.previa(c) #>> '{stock,0,contado_despues}') is not null, 'e10 previa informa conteo');
  perform zz.ok(exists (select 1 from jsonb_array_elements(zz.previa(c)->'stock') s where (s->>'contado_despues')::boolean), 'e10 previa marca contado');
  perform zz.borrar(c);
  perform zz.igual(zz.stock(a), 10::numeric, 'e10 borrar revierte neto con ajustes (19-9)');
  perform zz.igual(zz.stock(b), 4::numeric, 'e10 b');
  perform zz.igual((select count(*) from ingresos_sin_confirmar where nota like 'comprobante:'||c||':item:%'), 0::bigint, 'e10 sin espera');
end $$;

-- ---------------------------------------------------------------- E11 bloqueos de cuenta corriente
create function zz.e11(v int) returns void language plpgsql as $$
declare p int := zz.prov('e11-'||v); c int; c2 int; n text := 'ZZ-E11-'||v; a int := zz.producto('e11-'||v); i1 int;
begin
  c := zz.borrador(p, 'FACTURA_A', n, 100); i1 := zz.renglon(c, a, 2); perform zz.aprobar(c);
  perform zz.falla(format('select zz.editar(%s, %L, %L)', c, '{"total_comprobante": 0}', jsonb_build_array(jsonb_build_object('id_item', i1, 'cantidad', 5))), 'mayor a cero', 'e11 total cero');
  perform zz.falla(format('select zz.editar(%s, %L)', c, '{"descuento": -1}'), 'negativo', 'e11 descuento negativo');
  -- importe del movimiento distinto del total
  update movimientos_cuenta_proveedor set importe = 99 where id_proveedor = p;
  perform zz.falla(format('select zz.editar(%s, %L)', c, '{"total_comprobante": 110}'), 'no coincide con el total', 'e11 importe distinto');
  update movimientos_cuenta_proveedor set importe = 100 where id_proveedor = p;
  -- movimiento dudoso: bloquea editar deuda y borrar (con stock: no tiene que revertir nada)
  insert into movimientos_cuenta_proveedor (id_proveedor, tipo, concepto, referencia_id, importe, saldo_resultante, usuario_responsable, fecha_operacion)
    values (p, 'CREDITO', 'ANULADO '||n, n, 1, 0, 'ZZ', current_date);
  perform zz.falla(format('select zz.editar(%s, %L)', c, '{"total_comprobante": 110}'), 'dudoso', 'e11 dudoso editar');
  perform zz.ok(zz.previa(c)->>'bloqueo' ilike '%no se pueden identificar%', 'e11 previa dudoso');
  perform zz.falla(format('select zz.borrar(%s)', c), 'no se pueden identificar', 'e11 dudoso borrar');
  delete from movimientos_cuenta_proveedor where id_proveedor = p and concepto like 'ANULADO%';
  -- mismo número exacto con otro tipo
  c2 := zz.borrador(p, 'REMITO', n, 5);
  perform zz.falla(format('select zz.editar(%s, %L)', c, '{"total_comprobante": 110}'), 'otro comprobante', 'e11 número compartido editar');
  perform zz.falla(format('select zz.borrar(%s)', c), 'otro comprobante', 'e11 número compartido borrar');
  perform zz.falla(format('select zz.borrar(%s)', c2), 'otro comprobante', 'e11 número compartido borrar el otro');
  delete from comprobantes_compra where id_comprobante = c2;
  -- venta en negativo desactivada
  insert into configuracion (clave, valor) values ('allow_overselling', 'false') on conflict (clave) do update set valor = 'false';
  update productos set stock_actual = 1 where id_producto = a;
  perform zz.falla(format('select zz.borrar(%s)', c), 'stock negativo', 'e11 negativo borrar');
  perform zz.falla(format('select zz.editar(%s, %L, %L)', c, '{"total_comprobante": 110}', jsonb_build_array(jsonb_build_object('id_item', i1, 'cantidad', 0.0))), 'inválidos', 'e11 cantidad cero');
  update productos set stock_actual = 0 where id_producto = a;
  perform zz.falla(format('select zz.editar(%s, %L, %L)', c, '{"total_comprobante": 110}', jsonb_build_array(jsonb_build_object('id_item', i1, 'cantidad', 1))), 'quedaría negativo', 'e11 negativo editar');
  update configuracion set valor = 'true' where clave = 'allow_overselling';
  -- ATOMICIDAD del borrado: falla en el último paso, después de revertir stock y deuda
  create function zz.explota() returns trigger language plpgsql as 'begin raise exception ''ZZ falla al final''; end';
  create trigger zz_explota before delete on comprobantes_compra for each row execute function zz.explota();
  perform zz.falla(format('select zz.borrar(%s)', c), 'ZZ falla al final', 'e11 atomicidad borrar');
  drop trigger zz_explota on comprobantes_compra; drop function zz.explota();
  perform zz.borrar(c);
  perform zz.igual(zz.deuda(p), 1000::numeric, 'e11 al final');
  perform zz.igual(zz.stock(a), -2::numeric, 'e11 con sobreventa permitida queda negativo');
end $$;

-- ---------------------------------------------------------------- E12 mismo número escrito distinto
create function zz.e12(v int) returns void language plpgsql as $$
declare p int := zz.prov('e12-'||v); q int := zz.prov('e12q-'||v); a int; b int; o int;
  na text := '000'||v||'-00000077'; nb text := v||'-77'; mb text;
begin
  a := zz.borrador(p, 'FACTURA_A', na, 100); perform zz.aprobar(a, true, false);
  b := zz.borrador(p, 'FACTURA_A', nb, 300); perform zz.aprobar(b, true, false);
  o := zz.borrador(q, 'FACTURA_A', na, 40); perform zz.aprobar(o, true, false);
  select m::text into mb from movimientos_cuenta_proveedor m where id_proveedor = p and referencia_id = nb;
  perform zz.igual(zz.deuda(p), 1400::numeric, 'e12 inicial');
  perform zz.borrar(a);
  perform zz.igual(zz.deuda(p), 1300::numeric, 'e12 sólo resta A');
  perform zz.igual(zz.movs(p, nb), 1::bigint, 'e12 movimiento de B sigue');
  perform zz.igual((select concat_ws(',', importe, concepto) from movimientos_cuenta_proveedor where id_proveedor = p and referencia_id = nb), concat_ws(',', '300.00', 'Comprobante '||nb), 'e12 B intacto');
  perform zz.igual(zz.deuda(q), 1040::numeric, 'e12 otro proveedor intacto');
  perform zz.borrar(b);
  perform zz.igual(zz.deuda(p), 1000::numeric, 'e12 final');
end $$;

-- ---------------------------------------------------------------- E13 junto a corregir_impacto_comprobante
create function zz.e13(v int) returns void language plpgsql as $$
declare p int := zz.prov('e13-'||v, 0); c int; a int := zz.producto('e13-'||v);
begin
  c := zz.borrador(p, 'FACTURA_A', 'ZZ-E13-'||v, 100); perform zz.renglon(c, a, 4);
  insert into regla_impacto_proveedor (id_proveedor, tipo_comprobante, afecta_cta_cte, afecta_stock, accion_cta_cte, accion_stock, accion_costo)
    values (p, 'FACTURA_A', true, true, 'suma', 'suma', 'sin_accion');
  perform zz.aprobar(c);
  perform corregir_impacto_comprobante(c, false, false, 'ZZ');
  perform zz.igual(zz.stock(a), 10::numeric, 'e13 corregir revirtió');
  perform zz.igual(zz.deuda(p), 0::numeric, 'e13 deuda tras corregir');
  perform zz.borrar(c);
  perform zz.igual(zz.stock(a), 10::numeric, 'e13 no revierte dos veces');
  perform zz.igual(zz.deuda(p), 0::numeric, 'e13 no resta dos veces');
end $$;

-- ---------------------------------------------------------------- E14 permisos
create function zz.como(rol text, uid text, q text) returns void language plpgsql as $$
begin
  perform set_config('zz.uid', uid, true);
  perform set_config('role', rol, true);
  execute q;
end $$;
create function zz.e14(v int) returns void language plpgsql as $$
declare p int := zz.prov('e14-'||v); c int; q_ed text; q_bo text; q_pr text; r text; adm text := '00000000-0000-0000-0000-00000000000a';
  ven text := '00000000-0000-0000-0000-00000000000b'; f text;
begin
  c := zz.borrador(p, 'FACTURA_A', 'ZZ-E14-'||v, 100); perform zz.aprobar(c, true, false);
  q_ed := format('select public.editar_comprobante_aprobado(%s, %L)', c, '{"total_comprobante": 1}');
  q_bo := format('select public.borrar_comprobante(%s, %L)', c, 'ZZ');
  q_pr := format('select public.borrar_comprobante_previa(%s)', c);
  perform zz.falla(format('select zz.como(%L, %L, %L)', 'authenticated', ven, q_ed), 'No autorizado', 'e14 vendedor editar');
  perform zz.falla(format('select zz.como(%L, %L, %L)', 'authenticated', '', q_ed), 'No autorizado', 'e14 sin uid editar');
  perform zz.falla(format('select zz.como(%L, %L, %L)', 'service_role', adm, q_ed), 'permission denied', 'e14 service_role no edita');
  foreach r in array array[ven, adm] loop
    perform zz.falla(format('select zz.como(%L, %L, %L)', 'authenticated', r, q_bo), 'permission denied', 'e14 authenticated borrar');
    perform zz.falla(format('select zz.como(%L, %L, %L)', 'authenticated', r, q_pr), 'permission denied', 'e14 authenticated previa');
  end loop;
  foreach f in array array[q_ed, q_bo, q_pr, 'select * from public.comprobante_stock(1)', 'select * from public.comprobante_movimientos_cc(1, ''x'')'] loop
    perform zz.falla(format('select zz.como(%L, %L, %L)', 'anon', adm, f), 'permission denied', 'e14 anon');
  end loop;
  perform zz.falla(format('select zz.como(%L, %L, %L)', 'authenticated', adm, 'select * from public.comprobante_stock(1)'), 'permission denied', 'e14 auxiliar');
  perform set_config('zz.uid', adm, true);
  perform zz.igual(zz.deuda(p), 1100::numeric, 'e14 nada cambió');
end $$;

-- ---------------------------------------------------------------- E15 límites conocidos (documentan el comportamiento actual)
create function zz.e15(v int) returns void language plpgsql as $$
declare p int := zz.prov('e15-'||v); c int; n text := 'ZZ-E15-'||v; pr jsonb;
begin
  -- (a) un "Recibo X" creado por la carga manual queda como dudoso: no se puede borrar.
  c := zz.borrador(p, 'RECIBO_A', n||'r', 10);
  insert into movimientos_cuenta_proveedor (id_proveedor, tipo, concepto, referencia_id, importe, saldo_resultante, usuario_responsable, fecha_operacion)
    values (p, 'CREDITO', 'Recibo A '||n||'r', n||'r', 10, 0, 'ZZ', current_date);
  perform zz.falla(format('select zz.borrar(%s)', c), 'no se pueden identificar', 'e15 recibo manual bloqueado');
  -- (b) un pago histórico escrito "Transferencias <n° de factura>" sin fila en pagos_proveedor se toma como propio:
  --     se borraría junto con la factura. La previa tiene que avisarlo.
  c := zz.borrador(p, 'FACTURA_A', n, 100); perform zz.aprobar(c, true, false);
  insert into movimientos_cuenta_proveedor (id_proveedor, tipo, concepto, referencia_id, importe, saldo_resultante, usuario_responsable, fecha_operacion)
    values (p, 'PAGO', 'Transferencias '||n, n, 100, 0, 'ZZ', current_date);
  pr := zz.previa(c);
  perform zz.igual((pr->>'movimientos_cc')::int, 2, 'e15 cuenta 2 como propios');
  perform zz.ok(pr->>'aviso' ilike '%2 movimientos%', 'e15 la previa avisa: ' || pr::text);
end $$;

-- ---------------------------------------------------------------- correr cada escenario dos veces
\echo
do $$
declare e text; v int; antes int; total int; fallas int := 0;
begin
  foreach e in array array['e01','e02','e03','e04','e05','e06','e07','e08','e09','e10','e11','e12','e13','e14','e15'] loop
    for v in 1..2 loop
      select n into antes from zz.conteo;
      begin
        execute format('select zz.%I(%s)', e, v);
        select n into total from zz.conteo;
        raise warning '% vuelta %: OK (% asserts)', e, v, total - antes;
      exception when others then
        fallas := fallas + 1;
        raise warning '% vuelta %: FALLÓ -> %', e, v, sqlerrm;
      end;
    end loop;
  end loop;
  select n into total from zz.conteo;
  raise warning 'TOTAL: % asserts OK, % escenario(s) con falla', total, fallas;
  if fallas > 0 then create temp table zz_fallas(x int); end if;
end $$;
do $$ begin if to_regclass('pg_temp.zz_fallas') is not null then raise exception 'hay escenarios fallidos'; end if; end $$;
