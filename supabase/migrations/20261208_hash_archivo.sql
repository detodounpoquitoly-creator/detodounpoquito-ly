-- 20261208_hash_archivo.sql
-- Control temprano de duplicados: guarda el SHA-256 del archivo de cada comprobante.
-- Sirve para avisar al elegir el archivo (cámara, archivo local o Drive) que ese mismo
-- documento ya se cargó, aunque venga renombrado o copiado.
-- El código tolera que la columna falte (42703/PGRST204): sin esta migración solo no se
-- detecta el duplicado por hash; la carga y el control por número siguen igual.
-- Se puede correr más de una vez.

alter table comprobantes_compra add column if not exists hash_archivo text;

comment on column comprobantes_compra.hash_archivo is 'SHA-256 del archivo original (hex). Detecta el mismo documento cargado de nuevo.';

create index if not exists idx_comprobantes_compra_hash
  on comprobantes_compra (hash_archivo)
  where hash_archivo is not null;
