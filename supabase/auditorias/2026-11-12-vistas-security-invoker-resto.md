# Verificación: security_invoker en el resto de vistas (2026-11-12)

Migración `seguridad_vistas_security_invoker_resto` aplicada a `dmnqrjuhqeranentmnsb`.
Cambiadas a security_invoker: `catalogo_web`, `precios_venta`, `panel_productos`, `pedido_items`.

## Incidente y reversión
- Al cambiar `catalogo_web` a security_invoker, `anon` pasó de 1778 a 0 filas.
- Causa: la vista depende de `productos` y `ofertas`, que no permiten leer a `anon` con ese modo.
- Acción: revertida con `ALTER VIEW catalogo_web RESET (security_invoker)` (migración `revertir_catalogo_web_security_invoker`).
- Resultado tras revertir (dos pasadas iguales): 1778 filas para `anon`.

## Estado final de las vistas
- `catalogo_web`: sin cambio (definer). Pendiente de resolver con políticas en `productos` y `ofertas` o con otra vía.
- `precios_venta`, `panel_productos`: security_invoker. `anon` no las lee (antes tampoco).
- `pedido_items`: security_invoker. `anon` 0 filas (antes 0).
- `v_costos_comprobante`, `items_compra_pendientes_limpios`: security_invoker (ver registro previo).

## No verificado
- Panel de administrador con sesión real (costos, productos, pedidos).
- Pedidos de clientes registrados (`pedido_items` con `authenticated`).
