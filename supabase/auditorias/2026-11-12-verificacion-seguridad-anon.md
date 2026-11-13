# Verificación: revocar EXECUTE a PUBLIC y anon (2026-11-12)

Migración aplicada a `dmnqrjuhqeranentmnsb` con nombre `seguridad_revocar_anon`.
Archivo fuente: `supabase/migrations/20261112_seguridad_revocar_anon.sql`.

## Antes
- 11 funciones con `=X` (PUBLIC), `anon=X`, `authenticated=X`, `service_role=X`.

## Después (dos pasadas iguales, solo lectura)
- Con PUBLIC: 0 de 11.
- Con anon: 0 de 11.
- Con authenticated: 11 de 11.

## Prueba funcional (dos pasadas iguales)
- `set local role anon; select * from descuento_pedido('PRUEBA')`: responde sin error de permisos (0 filas, esperado sin sesión). Función no revocada.
