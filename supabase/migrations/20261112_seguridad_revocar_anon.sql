-- BORRADOR. NO APLICAR A PRODUCCION sin revision de Ly.
-- Objetivo: que el rol anon (visitante sin sesion) no pueda ejecutar funciones
-- SECURITY DEFINER que escriben datos o que solo usa el panel de administracion.
--
-- Criterio: se revoca EXECUTE a anon solo si ningun componente publico
-- (tienda, catalogo, pagina de cliente) llama la funcion. Verificado por busqueda
-- en app/ y components/ de dtup-web (rama main, d279e84).
--
-- NO incluidas (la tienda publica las llama o pueden usarse en politicas RLS):
--   descuento_pedido  (components/tienda.tsx)
--   crear_pedido      (app/api/ventas/crear, verificar cliente Supabase usado)
--   reposiciones      (app/mascotas/mis-mascotas.tsx, verificar cliente)
--   tiene_permiso, es_admin, es_staff, rol_actual (usadas por politicas RLS)
--   registrar_evento  (lib/crecimiento.ts, cliente navegador: puede ser visitante)
--   mi_codigo_referido (lib/crecimiento.ts, cliente con sesion; revisar si anon lo usa)
--   crear_pedido en app/api/ventas/crear usa supabaseServer: revisar si la sesion es anon
--   _referido_pct, referidos_por_estado_venta: sin llamadas en app/, components/ ni lib/
--     (candidatas a revocar a anon tras confirmar que no las usa ningun trigger)

BEGIN;

-- Escritura de pedidos y comprobantes: solo panel autenticado
REVOKE EXECUTE ON FUNCTION public.archivar_pedido(integer, boolean)                       FROM anon;
REVOKE EXECUTE ON FUNCTION public.borrar_pedido(integer)                                  FROM anon;
REVOKE EXECUTE ON FUNCTION public.corregir_impacto_comprobante(integer, boolean, boolean, text, text) FROM anon;
REVOKE EXECUTE ON FUNCTION public.fijar_accion_proveedor_tipo(integer, text, text, text, text, text) FROM anon;
REVOKE EXECUTE ON FUNCTION public.vincular_duplicados(integer, text, integer, integer)    FROM anon;

-- Reportes de administracion (panel crecimiento)
REVOKE EXECUTE ON FUNCTION public.metricas_crecimiento(integer)                           FROM anon;
REVOKE EXECUTE ON FUNCTION public.lista_referidos()                                       FROM anon;

-- Funciones de trigger o de perfil: no deben invocarse por RPC desde anon
REVOKE EXECUTE ON FUNCTION public.proteger_perfil()                                       FROM anon;

COMMIT;

-- Verificacion manual despues de aplicar (en SQL editor, rol anon):
--   select has_function_privilege('anon', 'public.borrar_pedido(integer)', 'EXECUTE');  -- debe ser false
-- Y repetir el get_advisors de seguridad: el aviso anon_security_definer_function_executable
-- debe bajar en el conteo.
