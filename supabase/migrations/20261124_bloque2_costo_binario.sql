-- Bloque 2: efecto Costo BINARIO (Sí/No) en corregir_impacto_comprobante. Parche sobre la versión de
-- 20261124_bloque2_efecto_costo_en_correccion.sql: se elimina toda dependencia de suma/resta en el costo.
--   Sí  (p_costo true): aplica costos del comprobante (costo_base bruto limpio) y deja accion_costo = 'suma'.
--   No  (p_costo false): revierte con historial_costos real (sin tocar descuento_pct) y deja accion_costo = 'sin_accion'.
-- Misma firma (6 parámetros). No toca fijar_accion_proveedor_tipo ni datos de negocio.
do $do$
declare d text; n text;
begin
  d := pg_get_functiondef('public.corregir_impacto_comprobante(integer,boolean,boolean,text,text,boolean)'::regprocedure);
  n := d;
  n := replace(n, $p$  if v_costo is true and c.imputa_costo is distinct from true and acc_cto not in ('suma','resta') then
    raise exception 'Sin acción de costo para proveedor % tipo %', c.id_proveedor, c.tipo_comprobante;
  end if;
$p$, '');
  n := replace(n, $p$c.imputa_costo is distinct from true and acc_cto = 'suma'$p$, $p$c.imputa_costo is distinct from true$p$);
  n := replace(n, $p$v_costo is distinct from true and acc_cto = 'suma'$p$, $p$v_costo is distinct from true$p$);
  n := replace(n, $p$case when v_costo is true then acc_cto else 'sin_accion' end$p$, $p$case when v_costo is true then 'suma' else 'sin_accion' end$p$);
  if n = d or n like '%acc_cto = ''suma''%' or n like '%Sin acción de costo%' then
    raise exception 'El parche no se aplicó por completo';
  end if;
  execute n;
end $do$;
