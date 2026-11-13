-- BORRADOR. NO APLICAR A PRODUCCION sin revision de Ly.
-- Objetivo: que el rol anon (visitante sin sesion) no pueda ejecutar funciones
-- SECURITY DEFINER que escriben datos o que solo usa el panel de administracion.
--
-- Por que PUBLIC: en PostgreSQL las funciones tienen EXECUTE para PUBLIC por defecto.
-- ACL verificado en produccion (solo lectura, 2026-11-12): {=X/postgres, anon=X, authenticated=X, service_role=X}.
-- Revocar solo a anon no basta; hay que revocar a PUBLIC y volver a conceder a
-- authenticated y service_role (panel y API del servidor).
--
-- Criterio: se revoca solo si ningun componente publico (tienda, catalogo,
-- pagina de cliente, navegador de visitante) llama la funcion.
--
-- NO incluidas (la tienda publica o el navegador las llama, o son de RLS):
--   descuento_pedido  (components/tienda.tsx, visitante anonimo)
--   reposiciones      (app/mascotas/mis-mascotas.tsx, cliente)
--   registrar_evento  (lib/crecimiento.ts, cliente navegador: puede ser visitante)
--   tiene_permiso, es_admin, es_staff, rol_actual (usadas por politicas RLS)
--   mi_codigo_referido (lib/crecimiento.ts, cliente con sesion; revisar si anon lo usa)

BEGIN;

-- Escritura de pedidos y comprobantes: solo panel autenticado
REVOKE EXECUTE ON FUNCTION public.archivar_pedido(integer, boolean)                       FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.borrar_pedido(integer)                                  FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.corregir_impacto_comprobante(integer, boolean, boolean, text, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.fijar_accion_proveedor_tipo(integer, text, text, text, text, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.vincular_duplicados(integer, text, integer, integer)    FROM PUBLIC, anon;

-- Reportes de administracion (panel crecimiento)
REVOKE EXECUTE ON FUNCTION public.metricas_crecimiento(integer)                           FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.lista_referidos()                                       FROM PUBLIC, anon;

-- Funciones de trigger o de perfil: no deben invocarse por RPC desde anon
REVOKE EXECUTE ON FUNCTION public.proteger_perfil()                                       FROM PUBLIC, anon;

-- Verificado 2026-11-12 (SQL solo lectura): owner postgres, SECURITY DEFINER.
-- Las llamadas internas (desde funciones definer) corren como postgres, no afectan.
-- crear_pedido: su unica llamada (app/api/ventas/crear) exige usuario autenticado antes del RPC.
REVOKE EXECUTE ON FUNCTION public.crear_pedido(jsonb, integer, text, text)                FROM PUBLIC, anon;
-- _referido_pct: solo la usan crear_pedido y descuento_pedido (llamadas internas).
REVOKE EXECUTE ON FUNCTION public._referido_pct()                                         FROM PUBLIC, anon;
-- referidos_por_estado_venta: solo la ejecuta un trigger sobre ventas, no la app.
REVOKE EXECUTE ON FUNCTION public.referidos_por_estado_venta()                            FROM PUBLIC, anon;

-- Conceder de nuevo a roles autenticados y de servidor (panel y API)
GRANT EXECUTE ON FUNCTION public.archivar_pedido(integer, boolean)                       TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.borrar_pedido(integer)                                  TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.corregir_impacto_comprobante(integer, boolean, boolean, text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.fijar_accion_proveedor_tipo(integer, text, text, text, text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.vincular_duplicados(integer, text, integer, integer)    TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.metricas_crecimiento(integer)                           TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.lista_referidos()                                       TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.proteger_perfil()                                       TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.crear_pedido(jsonb, integer, text, text)                TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public._referido_pct()                                         TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.referidos_por_estado_venta()                            TO authenticated, service_role;

COMMIT;

-- Verificacion manual despues de aplicar (rol anon):
--   select has_function_privilege('anon', 'public.borrar_pedido(integer)', 'EXECUTE');  -- debe ser false
-- Y repetir el get_advisors de seguridad: el aviso anon_security_definer_function_executable
-- debe bajar en el conteo.
