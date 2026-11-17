-- Fase 3a: discriminación de percepciones (IIBB / IVA) e IVA por renglón.
-- Aplicar en el SQL editor de Supabase. Es idempotente (if not exists).

alter table public.comprobantes_compra
  add column if not exists perc_iibb numeric(14,2) not null default 0,
  add column if not exists perc_iva  numeric(14,2) not null default 0;

alter table public.items_compra
  add column if not exists iva_pct   numeric(5,2)  not null default 21,
  add column if not exists perc_iibb numeric(14,2) not null default 0,
  add column if not exists perc_iva  numeric(14,2) not null default 0;

-- Las percepciones ya cargadas eran IIBB (3% en Nestlé): sólo hay 3 comprobantes con percepciones.
update public.comprobantes_compra
   set perc_iibb = total_percepciones
 where total_percepciones > 0
   and perc_iibb = 0
   and perc_iva = 0;

-- Descuento real por renglón: cuando está en 0 pero el importe es menor a precio × cantidad.
-- Se exige una diferencia de al menos 0,5% para no interpretar redondeos de centavos como descuento.
update public.items_compra
   set descuento_pct = round((1 - importe_total / nullif(precio_unitario * cantidad, 0)) * 100, 2)
 where descuento_pct = 0
   and precio_unitario > 0
   and cantidad > 0
   and importe_total > 0
   and importe_total < round(precio_unitario * cantidad, 2) - 0.01
   and round((1 - importe_total / (precio_unitario * cantidad)) * 100, 2) >= 0.5;
