-- Prueba aislada (base temporal vacía, NUNCA en producción).
create role anon; create role authenticated; create role service_role;
create schema auth; create function auth.uid() returns uuid language sql as 'select null::uuid';
create function public.es_admin() returns boolean language sql as 'select true';
create function public.tiene_permiso(text) returns boolean language sql as 'select true';
create function public.recalcular_producto(integer) returns void language sql as 'select';
create table perfiles(id uuid, nombre text);
create table productos(id_producto int primary key, costo_base numeric, descuento_pct numeric);
create table historial_costos(id_producto int, costo_anterior numeric, costo_nuevo numeric, origen_cambio text, usuario_responsable text);
create table v_costos_comprobante(id_producto int, costo_comprobante numeric, costo_comprobante_bruto numeric, descuento_pct numeric, numero_comprobante text);
insert into productos values (1,100,0),(2,100,0),(3,100,0),(4,0,0),(5,100,0);
-- 1: precio 0 con importe  2: importe 0  3: sube  4: sin costo y precio 0  5: baja
insert into v_costos_comprobante values (1,500,0,0,'A'),(2,0,0,0,'B'),(3,150,150,10,'C'),(4,200,0,0,'D'),(5,80,80,0,'E');
\i supabase/migrations/20261128_costos_no_pisar_con_cero.sql
\i supabase/migrations/20261128_costos_no_pisar_con_cero.sql
create function ok(p boolean, p_nombre text) returns text language plpgsql as $$ begin if p is not true then raise exception 'FALLA: %', p_nombre; end if; return 'OK ' || p_nombre; end $$;
select ok(aplicar_costos_comprobantes(array[1,2,3,4,5]) = 1, 'solo actualiza el que sube');
select ok((select costo_base from productos where id_producto=1)=100, 'precio 0 no pisa el costo');
select ok((select costo_base from productos where id_producto=2)=100, 'importe 0 no pisa el costo');
select ok((select costo_base=150 and descuento_pct=10 from productos where id_producto=3), 'el que sube se actualiza');
select ok((select costo_base from productos where id_producto=4)=0, 'sin costo y precio 0 queda igual');
select ok((select costo_base from productos where id_producto=5)=100, 'una baja no se aplica sola');
select ok((select count(*) from historial_costos)=1, 'un solo registro en el historial');
