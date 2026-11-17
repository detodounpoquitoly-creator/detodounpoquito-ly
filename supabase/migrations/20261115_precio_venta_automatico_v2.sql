-- Migración: Precio de venta automático al cambiar costo (v3 - fix INSERT historial_precios + trigger BEFORE)
-- Fecha: 2026-11-16
-- Trigger en tabla precios: al actualizar costo_unitario, recalcula precio_publico/precio_reventa
-- usando la misma fórmula que lib/reglas-precios.ts (márgenes de margenes_categoria)
-- Fix v3: el INSERT usaba columnas de la tabla precios (no existen en historial_precios)
-- y el trigger era AFTER (modificar NEW en un AFTER no persiste nada). Ahora BEFORE.

-- 1. Función auxiliar: normalizar texto (igual que JS norm)
CREATE OR REPLACE FUNCTION norm_text(t text) RETURNS text AS $$
  SELECT lower(trim(regexp_replace(t, '[\u0300-\u036f]', '', 'g')));
$$ LANGUAGE sql IMMUTABLE;

-- 2. Función: margen sugerido según categoría y presentación
-- Equivalente a margenSugerido() en lib/reglas-precios.ts
CREATE OR REPLACE FUNCTION margen_sugerido(
  p_categoria text,
  p_es_fraccion boolean,
  p_tipo_fraccion text,
  p_cantidad_fraccion numeric
) RETURNS numeric AS $$
DECLARE
  v_cat text := norm_text(p_categoria);
  v_margen numeric;
BEGIN
  -- Quitar plural simple (ARTÍCULOS → ARTICULO, ALIMENTOS → ALIMENTO)
  -- IMPORTANTE: quitar el plural en AMBOS lados (la tabla guarda "ALIMENTOS")
  v_cat := regexp_replace(v_cat, 's$', '');

    IF p_es_fraccion THEN
    -- Fracción: buscar primero x<N> (x1, x3, x5), luego por tipo_fraccion
    IF p_cantidad_fraccion IS NOT NULL AND p_cantidad_fraccion > 0 THEN
      SELECT margen INTO v_margen
      FROM margenes_categoria
      WHERE regexp_replace(norm_text(categoria), 's$', '') = v_cat
        AND norm_text(presentacion) = 'x' || p_cantidad_fraccion::text
      LIMIT 1;
    END IF;

    IF v_margen IS NULL AND p_tipo_fraccion IS NOT NULL THEN
      SELECT margen INTO v_margen
      FROM margenes_categoria
      WHERE regexp_replace(norm_text(categoria), 's$', '') = v_cat
        AND norm_text(presentacion) = norm_text(p_tipo_fraccion)
      LIMIT 1;
    END IF;
  ELSE
    -- Producto entero: presentación "No"
    SELECT margen INTO v_margen
    FROM margenes_categoria
    WHERE regexp_replace(norm_text(categoria), 's$', '') = v_cat
      AND presentacion = 'No'
    LIMIT 1;
  END IF;

  RETURN v_margen;
END;
$$ LANGUAGE plpgsql STABLE;

-- 3. Función: costo con impuestos (neto × (1 + IVA + percepción + retención))
-- Equivalente a costoConImpuestos() en lib/reglas-precios.ts
CREATE OR REPLACE FUNCTION costo_con_impuestos(
  p_costo_neto numeric,
  p_tiene_iva boolean,
  p_percepcion_pct numeric DEFAULT 0,
  p_retencion_pct numeric DEFAULT 0
) RETURNS numeric AS $$
DECLARE
  v_iva numeric := CASE WHEN p_tiene_iva THEN 21 ELSE 0 END;
  v_total_pct numeric := v_iva + COALESCE(p_percepcion_pct, 0) + COALESCE(p_retencion_pct, 0);
BEGIN
  RETURN round(p_costo_neto * (1 + v_total_pct / 100) * 100) / 100;
END;
$$ LANGUAGE plpgsql IMMUTABLE;

-- 4. Función: precio público (costo con impuestos × (1 + margen/100), ceil a centena)
-- Equivalente a precioPublico() en lib/reglas-precios.ts
CREATE OR REPLACE FUNCTION precio_publico(
  p_costo_base numeric,
  p_margen numeric
) RETURNS numeric AS $$
BEGIN
  IF p_costo_base <= 0 OR p_margen IS NULL THEN RETURN 0; END IF;
  -- redondeo a 6 decimales antes del ceil para evitar errores de coma flotante
  RETURN ceil(round(p_costo_base * (1 + p_margen / 100) * 1e6) / 1e6 / 100) * 100;
END;
$$ LANGUAGE plpgsql IMMUTABLE;

-- 5. Función: % reventa (87% ARTÍCULOS, 93% resto)
-- Equivalente a pctReventa() en lib/reglas-precios.ts
CREATE OR REPLACE FUNCTION pct_reventa(p_categoria text) RETURNS numeric AS $$
BEGIN
  IF regexp_replace(norm_text(p_categoria), 's$', '') = 'articulo' THEN RETURN 87; END IF;
  RETURN 93;
END;
$$ LANGUAGE plpgsql IMMUTABLE;

-- 6. Función principal: recalcular precio de venta (SIN parámetros, usa NEW del trigger)
-- Se llama desde trigger BEFORE UPDATE ON precios (costo_unitario)
CREATE OR REPLACE FUNCTION recalcular_precio_venta() RETURNS trigger AS $$
DECLARE
  v_prod record;
  v_costo_con_imp numeric;
  v_margen numeric;
  v_precio_pub numeric;
  v_precio_rev numeric;
  v_margen_pub numeric;
  v_margen_rev numeric;
  v_ahora timestamptz := now();
  v_id_producto integer := NEW.id_producto;
BEGIN
  -- Traer datos de producto + precios actuales
  SELECT p.*, pr.costo_unitario, pr.precio_publico, pr.margen_publico, pr.precio_reventa, pr.margen_reventa
  INTO v_prod
  FROM productos p
  JOIN precios pr ON pr.id_producto = p.id_producto
  WHERE p.id_producto = v_id_producto;

  IF NOT FOUND THEN
    RAISE NOTICE 'Producto % no tiene fila en precios', v_id_producto;
    RETURN NEW;
  END IF;

  -- Si costo_unitario es 0 o NULL, no recalcular (evita borrar precios)
  IF NEW.costo_unitario IS NULL OR NEW.costo_unitario <= 0 THEN
    RAISE NOTICE 'Producto %: costo_unitario <= 0, no recalcula', v_id_producto;
    RETURN NEW;
  END IF;

  -- Es fracción SI tiene padre (igual que en reglas-precios.ts: !!id_producto_padre)
  v_margen := margen_sugerido(
    v_prod.categoria,
    v_prod.id_producto_padre IS NOT NULL,
    v_prod.tipo_fraccion,
    v_prod.cantidad_fraccion
  );

  IF v_margen IS NULL THEN
    RAISE NOTICE 'Producto %: sin margen en margenes_categoria (cat=%, fracc=%, tipo=%, cant=%)',
      v_id_producto, v_prod.categoria, v_prod.id_producto_padre IS NOT NULL, v_prod.tipo_fraccion, v_prod.cantidad_fraccion;
    RETURN NEW;
  END IF;

  -- Calcular precio
  v_costo_con_imp := costo_con_impuestos(
    NEW.costo_unitario,
    v_prod.tiene_iva,
    v_prod.percepcion_pct,
    v_prod.retencion_pct
  );
  v_precio_pub := precio_publico(v_costo_con_imp, v_margen);
  v_precio_rev := round(v_precio_pub * pct_reventa(v_prod.categoria) / 100);
  v_margen_pub := CASE WHEN v_costo_con_imp > 0 THEN round(((v_precio_pub - v_costo_con_imp) / v_costo_con_imp) * 100 * 100) / 100 ELSE 0 END;
  v_margen_rev := CASE WHEN v_costo_con_imp > 0 THEN round(((v_precio_rev - v_costo_con_imp) / v_costo_con_imp) * 100 * 100) / 100 ELSE 0 END;

  -- Actualizar precios (usar NEW para que el trigger propague los cambios)
  NEW.precio_publico := v_precio_pub;
  NEW.margen_publico := v_margen_pub;
  NEW.precio_reventa := v_precio_rev;
  NEW.margen_reventa := v_margen_rev;
  NEW.fecha_actualizacion := v_ahora;

  -- Historial de precio (columnas reales de historial_precios; solo si el precio cambió)
  IF v_precio_pub IS DISTINCT FROM OLD.precio_publico THEN
    INSERT INTO historial_precios (
      id_producto, precio_anterior, precio_nuevo, tipo_cambio,
      porcentaje_cambio, margen_anterior, margen_nuevo,
      usuario_responsable, documento_ref, motivo
    ) VALUES (
      v_id_producto,
      OLD.precio_publico,
      v_precio_pub,
      'COMPROBANTE',
      CASE WHEN OLD.precio_publico > 0
           THEN round(((v_precio_pub / OLD.precio_publico) - 1) * 100, 2) END,
      OLD.margen_publico,
      v_margen_pub,
      'system',
      'auto_costo',
      'Recalculo automatico por cambio de costo_unitario'
    );
  END IF;

  RAISE NOTICE 'Producto %: costo=% → precio_pub=% (margen=%) precio_rev=%', v_id_producto, NEW.costo_unitario, v_precio_pub, v_margen, v_precio_rev;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 7. Trigger: BEFORE UPDATE OF costo_unitario ON precios
-- Debe ser BEFORE: en un AFTER, modificar NEW no persiste en la fila
DROP TRIGGER IF EXISTS trg_precio_venta_auto ON precios;
CREATE TRIGGER trg_precio_venta_auto
BEFORE UPDATE OF costo_unitario ON precios
FOR EACH ROW
WHEN (OLD.costo_unitario IS DISTINCT FROM NEW.costo_unitario)
EXECUTE FUNCTION recalcular_precio_venta();

-- 8. Comentario para referencia
COMMENT ON TRIGGER trg_precio_venta_auto ON precios IS 'Recalcula precio_publico/precio_reventa automáticamente al cambiar costo_unitario (usa margenes_categoria).';