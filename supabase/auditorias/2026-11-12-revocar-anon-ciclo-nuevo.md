# Verificación: revocar PUBLIC y anon en cargar_comprobante_json_nuevo (2026-11-12)

Migración aplicada a `dmnqrjuhqeranentmnsb` con nombre `seguridad_revocar_anon_ciclo_nuevo`.

## Después (dos pasadas iguales, solo lectura)
- PUBLIC: no.
- anon: no.
- authenticated: sí.
- service_role: sí.

Cliente conocido: `lib/ciclo-comprobantes-nuevo.ts` (rama `worktree-proceso-comprobantes-nuevo`) usa `supabaseAdmin()` con clave de servicio. No depende de anon.
