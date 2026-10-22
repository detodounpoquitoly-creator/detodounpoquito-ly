-- FASE 3: HABILITAR RLS + CREAR POLÍTICAS POR ROL
-- Tablas: productos, precios, comprobantes_compra, proveedores, alias_producto_proveedor, archivos_procesados, tmp_ocr, propuestas_mapeo
-- Ejecutada en BD viva 2026-10-22 09:57 UTC

-- ============================================================
-- 1. PRODUCTOS — RLS ON
-- ============================================================
ALTER TABLE public.productos ENABLE ROW LEVEL SECURITY;

-- Cliente: solo ve productos ACTIVOS + visible_web
CREATE POLICY productos_cliente ON public.productos
  FOR SELECT TO authenticated
  USING (estado = 'ACTIVO' AND visible_web);

-- Admin: ve TODO
CREATE POLICY productos_admin ON public.productos
  FOR ALL TO authenticated
  USING (public.es_admin())
  WITH CHECK (public.es_admin());

-- ============================================================
-- 2. PRECIOS — RLS ON (solo admin)
-- ============================================================
ALTER TABLE public.precios ENABLE ROW LEVEL SECURITY;

CREATE POLICY precios_admin ON public.precios
  FOR ALL TO authenticated
  USING (public.es_admin())
  WITH CHECK (public.es_admin());

-- ============================================================
-- 3. COMPROBANTES_COMPRA — RLS ON (solo admin)
-- ============================================================
ALTER TABLE public.comprobantes_compra ENABLE ROW LEVEL SECURITY;

CREATE POLICY comprobantes_admin ON public.comprobantes_compra
  FOR ALL TO authenticated
  USING (public.es_admin())
  WITH CHECK (public.es_admin());

-- ============================================================
-- 4. PROVEEDORES — RLS ON (solo admin)
-- ============================================================
ALTER TABLE public.proveedores ENABLE ROW LEVEL SECURITY;

CREATE POLICY proveedores_admin ON public.proveedores
  FOR ALL TO authenticated
  USING (public.es_admin())
  WITH CHECK (public.es_admin());

-- ============================================================
-- 5. ALIAS_PRODUCTO_PROVEEDOR — RLS ON (admin only)
-- ============================================================
ALTER TABLE public.alias_producto_proveedor ENABLE ROW LEVEL SECURITY;

CREATE POLICY alias_admin ON public.alias_producto_proveedor
  FOR ALL TO authenticated
  USING (public.es_admin())
  WITH CHECK (public.es_admin());

-- ============================================================
-- 6. ARCHIVOS_PROCESADOS — RLS ON (admin only)
-- ============================================================
ALTER TABLE public.archivos_procesados ENABLE ROW LEVEL SECURITY;

CREATE POLICY archivos_admin ON public.archivos_procesados
  FOR ALL TO authenticated
  USING (public.es_admin())
  WITH CHECK (public.es_admin());

-- ============================================================
-- 7. TMP_OCR — RLS ON (admin only)
-- ============================================================
ALTER TABLE public.tmp_ocr ENABLE ROW LEVEL SECURITY;

CREATE POLICY tmp_ocr_admin ON public.tmp_ocr
  FOR ALL TO authenticated
  USING (public.es_admin())
  WITH CHECK (public.es_admin());

-- ============================================================
-- 8. PROPUESTAS_MAPEO — RLS ON (admin only)
-- ============================================================
ALTER TABLE public.propuestas_mapeo ENABLE ROW LEVEL SECURITY;

CREATE POLICY propuestas_admin ON public.propuestas_mapeo
  FOR ALL TO authenticated
  USING (public.es_admin())
  WITH CHECK (public.es_admin());

-- ============================================================
-- VERIFICACIÓN — todas las tablas con RLS = true
-- ============================================================
-- SELECT schemaname, tablename, rowsecurity
-- FROM pg_tables
-- WHERE schemaname = 'public' AND tablename IN (
--   'productos', 'precios', 'comprobantes_compra', 'proveedores',
--   'alias_producto_proveedor', 'archivos_procesados', 'tmp_ocr', 'propuestas_mapeo'
-- )
-- ORDER BY tablename;
