# Verificación: lectura pública de precio_publico para el catálogo (2026-11-12)

Migración `precios_lectura_publica_catalogo` aplicada a `dmnqrjuhqeranentmnsb`.
- Se revocó SELECT de tabla a `anon` en `precios`.
- Se concedió SELECT solo de `id_producto` y `precio_publico` a `anon`.
- Política `precios_publico_catalogo` para `anon` (FOR SELECT, USING true).

Resultados, dos pasadas iguales:
- `catalogo_web` como `anon`: 1778 filas (sin cambio).
- `costo_unitario` como `anon`: permission denied (cerrado).

Pendiente: cambiar `catalogo_web` a security_invoker. No hecho todavía.
