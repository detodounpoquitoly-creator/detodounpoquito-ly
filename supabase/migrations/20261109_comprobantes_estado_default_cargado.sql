-- Estado único de alta: el default de comprobantes_compra.estado pasa de PENDIENTE a CARGADO.
-- Pendiente de aprobación antes de aplicar en la base. No cambia filas existentes.
alter table public.comprobantes_compra
  alter column estado set default 'CARGADO'::character varying;
