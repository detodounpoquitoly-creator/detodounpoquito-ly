-- Fase 3b: imagen del comprobante en Supabase Storage.
-- Se guarda la ruta del objeto (no la URL: las URLs firmadas vencen).
alter table public.comprobantes_compra
  add column if not exists imagen_path text;
