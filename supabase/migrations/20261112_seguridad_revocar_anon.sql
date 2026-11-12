-- BORRADOR. NO APLICAR A PRODUCCION sin revision de Ly.
-- Objetivo: que el rol anon (visitante sin sesion) no pueda ejecutar funciones
-- SECURITY DEFINER que escriben datos o que solo usa el panel de administracion.
--
-- Criterio: se revoca EXECUTE a anon solo si ningun componente publico
-- (tienda, catalogo, pagina de cliente) llama la funcion. Verificado por busqueda
-- en app/ y components/ de dtup-web (rama main, d279e84).
--
-- NO incluidas (la tienda publica o el navegador las llama, o son de RLS):
--   descuento_pedido  (components/tienda.tsx, visitante anonimo)
--   reposiciones      (app/mascotas/mis-mascotas.tsx, cliente)
--   registrar_evento  (lib/crecimiento.ts, cliente navegador: puede ser visitante)
--   tiene_permiso, es_admin, es_staff, rol_actual (usadas por politicas RLS)
--   mi_codigo_referido (lib/crecimiento.ts, cliente con sesion; revisar si anon lo usa)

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

-- Verificado 2026-11-12 (SQL solo lectura): owner postgres, SECURITY DEFINER.
-- Las llamadas internas (desde funciones definer) corren como postgres, no afectan.
-- crear_pedido: su unica llamada (app/api/ventas/crear) exige usuario autenticado antes del RPC.
REVOKE EXECUTE ON FUNCTION public.crear_pedido(jsonb, integer, text, text)                FROM anon;
-- _referido_pct: solo la usan crear_pedido y descuento_pedido (llamadas internas).
REVOKE EXECUTE ON FUNCTION public._referido_pct()                                         FROM anon;
-- referidos_por_estado_venta: solo la ejecuta un trigger sobre ventas, no la app.
REVOKE EXECUTE ON FUNCTION public.referidos_por_estado_venta()                            FROM anon;

COMMIT;

-- Verificacion manual despues de aplicar (en SQL editor, rol anon):
--   select has_function_privilege('anon', 'public.borrar_pedido(integer)', 'EXECUTE');  -- debe ser false
-- Y repetir el get_advisors de seguridad: el aviso anon_security_definer_function_executable
-- debe bajar en el conteo.
