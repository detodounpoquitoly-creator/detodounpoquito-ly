# Cierre: catalogo_web con security_invoker (2026-11-12)

Migraciones aplicadas a `dmnqrjuhqeranentmnsb`:
1. `catalogo_web_lectura_anon`: se revocó SELECT de tabla a anon en `productos`; se concedió SELECT solo de columnas públicas (sin stock, precios de referencia, percepciones/retenciones); política `productos_catalogo_anon` (estado = 'ACTIVO' AND visible_web).
2. `catalogo_web_security_invoker`: `catalogo_web` pasa a security_invoker.

Verificación (dos pasadas iguales):
- `catalogo_web` como anon: 1778 filas (antes, con invoker sin política: 0).
- `productos.stock_actual` como anon: permission denied.
- Las 6 vistas de la base de seguridad tienen security_invoker=true.

Pendiente: revisar la página de ticket (`app/ticket/[id]/page.tsx`) con sesión real; lee nombre, es_fraccion y tipo_fraccion de productos.
