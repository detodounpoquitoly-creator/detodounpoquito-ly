-- Paso 4: saldo inicial por proveedor + saldo calculado + cuadre (reporte-saldos-proveedores.md, 27/11/2026).
create table if not exists public.saldo_inicial_proveedor (
  id_proveedor integer primary key references public.proveedores(id_proveedor),
  fecha_corte date not null,
  saldo numeric(14,2) not null,
  nota text,
  creado_por text default 'Ly',
  creado_at timestamptz default now()
);
alter table public.saldo_inicial_proveedor enable row level security;

insert into public.saldo_inicial_proveedor (id_proveedor, fecha_corte, saldo, nota) values
  (4, date '2026-10-06', 1300007.95, 'planilla CompRec 01/06/2026 al corte, sin arranque'),
  (5, date '2026-10-22', 1178615.88, 'planilla CompRec 01/06/2026 al corte, sin arranque'),
  (6, date '2026-05-31', 0.0, 'planilla CompRec 01/06/2026 al corte, sin arranque'),
  (7, date '2026-05-31', 0, 'planilla CompRec 01/06/2026 al corte, sin arranque'),
  (8, date '2026-09-30', 663898.5, 'planilla CompRec 01/06/2026 al corte, sin arranque'),
  (9, date '2026-06-08', -280000.0, 'planilla CompRec 01/06/2026 al corte, sin arranque'),
  (11, date '2026-05-31', 0.0, 'planilla CompRec 01/06/2026 al corte, sin arranque'),
  (12, date '2026-09-09', 2428548.0, 'planilla CompRec 01/06/2026 al corte, sin arranque'),
  (13, date '2026-10-07', 342612.25, 'planilla CompRec 01/06/2026 al corte, sin arranque'),
  (14, date '2026-10-23', 35681.27, 'planilla CompRec 01/06/2026 al corte, sin arranque'),
  (15, date '2026-05-31', 0, 'planilla CompRec 01/06/2026 al corte, sin arranque'),
  (16, date '2026-06-01', -295895.8, 'planilla CompRec 01/06/2026 al corte, sin arranque'),
  (19, date '2026-05-31', 0, 'planilla CompRec 01/06/2026 al corte, sin arranque'),
  (20, date '2026-10-17', 3586324.0, 'planilla CompRec 01/06/2026 al corte, sin arranque'),
  (22, date '2026-05-31', 0, 'planilla CompRec 01/06/2026 al corte, sin arranque'),
  (23, date '2026-05-31', 0, 'planilla CompRec 01/06/2026 al corte, sin arranque'),
  (24, date '2026-05-31', 0, 'planilla CompRec 01/06/2026 al corte, sin arranque'),
  (25, date '2026-10-09', 356143.42, 'planilla CompRec 01/06/2026 al corte, sin arranque'),
  (26, date '2026-05-31', 0, 'planilla CompRec 01/06/2026 al corte, sin arranque'),
  (27, date '2026-10-21', -777711.6, 'planilla CompRec 01/06/2026 al corte, sin arranque'),
  (28, date '2026-05-31', 0, 'planilla CompRec 01/06/2026 al corte, sin arranque'),
  (29, date '2026-06-08', 0.0, 'planilla CompRec 01/06/2026 al corte, sin arranque'),
  (30, date '2026-05-31', 0, 'planilla CompRec 01/06/2026 al corte, sin arranque'),
  (31, date '2026-05-31', 0, 'planilla CompRec 01/06/2026 al corte, sin arranque'),
  (32, date '2026-08-30', 693160.37, 'planilla CompRec 01/06/2026 al corte, sin arranque'),
  (33, date '2026-10-07', 601170.35, 'planilla CompRec 01/06/2026 al corte, sin arranque'),
  (37, date '2026-10-01', 0, 'planilla CompRec 01/06/2026 al corte, sin arranque'),
  (41, date '2026-05-31', 0.0, 'planilla CompRec 01/06/2026 al corte, sin arranque'),
  (45, date '2026-10-07', 863000.0, 'planilla CompRec 01/06/2026 al corte, sin arranque'),
  (48, date '2026-10-20', 490043.45, 'planilla CompRec 01/06/2026 al corte, sin arranque'),
  (49, date '2026-05-31', 0, 'planilla CompRec 01/06/2026 al corte, sin arranque'),
  (58, date '2026-05-31', 0, 'planilla CompRec 01/06/2026 al corte, sin arranque')
on conflict (id_proveedor) do update set fecha_corte = excluded.fecha_corte, saldo = excluded.saldo, nota = excluded.nota;

-- Saldo = saldo inicial + movimientos de la base con fecha posterior al corte (DEBITO suma; PAGO/CREDITO resta).
create or replace function public.saldo_cta_cte_calculado(p_id integer)
returns numeric language sql stable as $$
  select round(coalesce((select saldo from public.saldo_inicial_proveedor where id_proveedor = p_id), 0)
    + coalesce((select sum(case when m.tipo = 'DEBITO' then abs(m.importe) else -abs(m.importe) end)
        from public.movimientos_cuenta_proveedor m
        where m.id_proveedor = p_id
          and m.fecha_operacion > coalesce((select fecha_corte from public.saldo_inicial_proveedor where id_proveedor = p_id), date '1900-01-01')), 0), 2)
$$;

create or replace view public.v_cuadre_cta_cte with (security_invoker = true) as
select p.id_proveedor, p.razon_social, s.fecha_corte, s.saldo as saldo_inicial,
       c.saldo_deuda as saldo_guardado,
       public.saldo_cta_cte_calculado(p.id_proveedor) as saldo_calculado,
       round(coalesce(c.saldo_deuda, 0) - public.saldo_cta_cte_calculado(p.id_proveedor), 2) as diferencia
from public.proveedores p
left join public.saldo_inicial_proveedor s using (id_proveedor)
left join public.cuentas_proveedor c using (id_proveedor);

-- No se toca saldo_deuda. Cuando Ly lo apruebe:
-- update public.cuentas_proveedor c set saldo_deuda = public.saldo_cta_cte_calculado(c.id_proveedor), fecha_actualizacion = now();
