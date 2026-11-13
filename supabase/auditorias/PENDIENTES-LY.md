# Pendientes que solo puede hacer Ly (dtup-petshop, 2026-11-12)

Todo lo técnico que se podía hacer en producción está hecho y verificado. Lo que sigue depende de ti.

## 1. Activar protección de contraseñas filtradas (aviso `auth_leaked_password_protection`)
1. Entra a https://supabase.com/dashboard y abre el proyecto `dtup-petshop`.
2. Menú izquierdo: **Authentication**.
3. Busca la sección de contraseñas (**Settings** o **Policies**, según la versión del panel).
4. Activa **Leaked password protection** (protección contra contraseñas filtradas).
5. Guarda. Avísame y repito la verificación del aviso.

## 2. Probar el panel de administrador con tu sesión
Con tu cuenta de administrador entra a la web y revisa:
- Panel de costos de comprobantes (`CostosComprobantes`): debe cargar la lista.
- Productos: debe mostrar la lista completa, con stock y precios.
- Pedidos y ventas: deben cargar.
Si algo no carga, copia el mensaje de error y pásamelo.

## 3. Probar la página de ticket con sesión real
Abre un ticket de un pedido tuyo. Debe mostrar el nombre del producto. Si el nombre aparece vacío o da error, avísame.

## 4. Decidir sobre las tablas `*_nuevo` (aviso `rls_enabled_no_policy`, 15 tablas)
Las tablas `archivos_procesados_nuevo`, `comprobantes_compra_nuevo`, `items_compra_nuevo`, `movimientos_cuenta_proveedor_nuevo` y `proveedores_nuevo` no tienen políticas.
- Si las escribe el proceso nuevo con la clave de servicio (`SUPABASE_SERVICE_ROLE_KEY`), no hace falta nada: RLS sin políticas es correcto.
- Pregúntale al autor del proceso nuevo cuál clave usa. Si usa la clave pública (`anon`), hay que hablarlo antes de cambiar nada.

## 5. Decidir sobre las 8 funciones que `anon` aún ejecuta (aviso `anon_security_definer_function_executable`)
Son intencionales por ahora:
- Tienda y navegador: `descuento_pedido`, `registrar_evento`, `mi_codigo_referido`, `reposiciones`.
- Políticas de acceso: `es_admin`, `es_staff`, `rol_actual`, `tiene_permiso`.
Decisión tuya: aceptarlas como están (recomendado), o pedir que se revisen una por una.

## 6. Pendiente técnico (no urgente)
- Revisar `cargar_comprobante_json_nuevo`: ya no la puede ejecutar `anon`. Si el proceso nuevo deja de funcionar, avísame.

## Decisión registrada: protección de contraseñas filtradas (punto 1)
- Resultado: "Leaked password protection is available on Pro Plans and up". El plan actual no la permite.
- Decisión de Ly (2026-11-12): riesgo aceptado, sin cambio de plan.
- Mitigación recomendada: Authentication → Settings → Password requirements → mínimo 8 caracteres.
- Aviso `auth_leaked_password_protection` queda abierto por plan, no por omisión.

## Resultados de pruebas de Ly (2026-11-12)
- Panel de administrador (costos, productos, pedidos): ANDA. Confirmado por Ly.
- Página de ticket con sesión real: ANDA. Confirmado por Ly.
- Requisito de contraseña mínima de 8 caracteres: Ly reporta haberlo puesto ("listo").
