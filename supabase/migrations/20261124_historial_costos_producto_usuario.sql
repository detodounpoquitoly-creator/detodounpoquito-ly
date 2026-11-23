-- Lista cargada: quién la cargó (columna Usuario de la vista Lista). Aditiva y opcional.
alter table public.historial_costos_producto add column if not exists usuario_responsable text;
