-- Modificación del comprobante: cuándo y quién lo editó por última vez.
-- Aditiva y sin valores obligatorios: no cambia ningún dato existente.
alter table public.comprobantes_compra
  add column if not exists fecha_modificacion timestamptz,
  add column if not exists usuario_modificacion text;
