-- Prueba aislada (base temporal vacía, NUNCA en producción). Uso: psql -v ON_ERROR_STOP=1 -f este_archivo
create table public.comprobantes_compra (id_comprobante serial primary key, id_proveedor int not null, tipo_comprobante text not null, numero_comprobante text not null, estado text not null);
-- Repetidos que ya existían antes del control:
insert into comprobantes_compra(id_proveedor,tipo_comprobante,numero_comprobante,estado) values (1,'FACTURA_A','0002-00004247','APROBADO'),(1,'FACTURA_A','0002 00004247','APROBADO'),(1,'FACTURA_A','0009-00000001','CARGADO');
\i supabase/migrations/20261127_comprobante_numero_repetido.sql
\i supabase/migrations/20261127_comprobante_numero_repetido.sql

create function falla(p_sql text) returns boolean language plpgsql as $$ begin execute p_sql; return false; exception when sqlstate 'P0001' then return true; end $$;
create function ok(p boolean, p_nombre text) returns text language plpgsql as $$ begin if p is not true then raise exception 'FALLA: %', p_nombre; end if; return 'OK ' || p_nombre; end $$;

select ok(numero_comprobante_clave('0004-00057406') = '4-57406' and numero_comprobante_clave('0004 00057406') = '4-57406' and numero_comprobante_clave('000400057406') = '4-57406' and numero_comprobante_clave('4-57406') = '4-57406', 'misma clave en 4 formas');
select ok(numero_comprobante_clave('0004-00057406') <> numero_comprobante_clave('0040-0057406'), 'punto de venta distinto no se confunde');
select ok(numero_comprobante_clave('BORRADOR-1795243618538') is null, 'borrador sin número no se controla');
insert into comprobantes_compra(id_proveedor,tipo_comprobante,numero_comprobante,estado) values (27,'FACTURA_A','0004-00057406','APROBADO');
select ok(falla($q$insert into comprobantes_compra(id_proveedor,tipo_comprobante,numero_comprobante,estado) values (27,'FACTURA_A','0004 00057406','CARGADO')$q$), 'rechaza con espacio');
select ok(falla($q$insert into comprobantes_compra(id_proveedor,tipo_comprobante,numero_comprobante,estado) values (27,'FACTURA_A','4-57406','CARGADO')$q$), 'rechaza sin ceros');
insert into comprobantes_compra(id_proveedor,tipo_comprobante,numero_comprobante,estado) values (28,'FACTURA_A','0004-00057406','CARGADO'),(27,'NOTA_CREDITO_A','0004-00057406','CARGADO'),(27,'FACTURA_A','BORRADOR-1','BORRADOR'),(27,'FACTURA_A','BORRADOR-2','BORRADOR');
select ok(true, 'permite otro proveedor, otro tipo y varios borradores');
select ok(falla($q$update comprobantes_compra set numero_comprobante='0004 00057406' where numero_comprobante='BORRADOR-1'$q$), 'rechaza al completar un borrador');
update comprobantes_compra set estado = 'APROBADO' where numero_comprobante = '0009-00000001';
select ok(true, 'aprobar una factura única funciona');
update comprobantes_compra set estado = 'REVISAR' where id_comprobante = 1;
select ok(true, 'los repetidos viejos se pueden seguir modificando');
select ok(falla($q$update comprobantes_compra set estado='APROBADO' where id_comprobante=1$q$), 'no deja aprobar un repetido');
delete from comprobantes_compra where id_comprobante = 2;
update comprobantes_compra set estado = 'APROBADO' where id_comprobante = 1;
select ok(true, 'borrado el repetido, se puede aprobar');
