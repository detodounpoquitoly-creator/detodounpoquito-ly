# Verificación: vistas de costos con security_invoker (2026-11-12)

Migración aplicada a `dmnqrjuhqeranentmnsb` con nombre `seguridad_vistas_costos_invoker`.
Vistas: `v_costos_comprobante`, `items_compra_pendientes_limpios`.

- Antes, como `anon`: 434 filas de costos y 1 fila de items pendientes.
- Después (dos pasadas iguales): 0 y 0.

Pendiente: verificar que el panel de costos (`components/admin/CostosComprobantes.tsx`) sigue leyendo con sesión de administrador. No probado.
Pendiente: `catalogo_web` (1778 filas para `anon`) no se cambió; depende de `precios`, que solo tiene políticas de administrador.
