# Verificación: search_path fijo en 19 funciones (2026-11-12)

Migración aplicada a `dmnqrjuhqeranentmnsb` con nombre `seguridad_search_path_funciones`.
Valor: `search_path = public, extensions, pg_temp`.

- Antes: 19 funciones sin `search_path` configurado.
- Después (dos pasadas iguales): 19 de 19 con `search_path` configurado.
