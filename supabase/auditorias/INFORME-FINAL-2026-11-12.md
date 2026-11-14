# Informe final de seguridad: dtup-petshop (2026-11-12)

## Avisos: antes y después (get_advisors security)

| Aviso | Antes | Ahora | Estado |
|---|---|---|---|
| anon_security_definer_function_executable | 19 | 8 | Reducido. Las 8 que quedan son intencionales (ver PENDIENTES-LY.md, punto 5). |
| authenticated_security_definer_function_executable | 36 | 37 | Sube 1 por la función nueva `cargar_comprobante_json_nuevo`. Sigue siendo solo para usuarios autenticados. |
| security_definer_view | 6 | 0 | Resuelto. Las 8 vistas del esquema público tienen security_invoker. |
| function_search_path_mutable | 19 | 0 | Resuelto. 59 funciones del esquema con search_path configurado. |
| rls_enabled_no_policy | 10 | 15 | Sube 5 por las tablas `*_nuevo`. Pendiente de decisión (PENDIENTES-LY.md, punto 4). |
| auth_leaked_password_protection | 1 | 1 | Pendiente de Ly (PENDIENTES-LY.md, punto 1). |

## Cambios aplicados en producción (migraciones)
1. `seguridad_revocar_anon`: revoca PUBLIC y anon en 11 funciones de escritura y reporte.
2. `seguridad_revocar_anon_ciclo_nuevo`: revoca PUBLIC y anon en `cargar_comprobante_json_nuevo`.
3. `seguridad_search_path_funciones`: search_path fijo en 19 funciones.
4. `seguridad_vistas_costos_invoker`: `v_costos_comprobante` e `items_compra_pendientes_limpios` con security_invoker. Anon pasó de 434 y 1 filas a 0 y 0.
5. `precios_lectura_publica_catalogo`: anon solo lee `id_producto` y `precio_publico` de `precios`. Costo y márgenes cerrados.
6. `seguridad_vistas_security_invoker_resto`: `precios_venta`, `panel_productos`, `pedido_items` y `catalogo_web` pasaron a security_invoker. `catalogo_web` perdió filas para anon y se revirtió (`revertir_catalogo_web_security_invoker`).
7. `catalogo_web_lectura_anon`: anon lee de `productos` solo columnas públicas y solo filas visibles en la web. `stock_actual` cerrado.
8. `catalogo_web_security_invoker`: `catalogo_web` con security_invoker.

## Verificación final (dos pasadas iguales)
- Funciones SECURITY DEFINER ejecutables por anon: 8.
- Funciones del esquema público con search_path configurado: 59.
- Vistas con security_invoker: 8 de 8.
- `catalogo_web` como anon: 1778 filas.
- `items_compra_pendientes_limpios` como anon: 0 filas.
- `v_costos_comprobante` como anon: rechazada por permisos (no puede leer `costo_unitario`).
- `productos.stock_actual` como anon: permission denied.

## Incidentes y reversiones
- `catalogo_web` con security_invoker sin política en `productos`: 0 filas para anon. Revertido y corregido con la migración 7-8.
- Clasificador de seguridad bloqueó algunas migraciones; se aplicaron tras confirmación explícita.

## Pendientes
Ver `PENDIENTES-LY.md`.

## No verificado
- Panel de administrador y pedidos con sesión real (requiere tu cuenta).
- Página de ticket con sesión real.
