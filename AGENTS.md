<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# DTup Web — guía para agentes

Next 16 (App Router) + React 19 + Supabase (proyecto `dtup-petshop`). UI, textos y comentarios en español (es-AR;
montos con `Intl`). Deploy: merge a `main` → Vercel.

## Comandos

- `npm run dev` · `npm run build` · `npm run lint`
- Typecheck: `npx tsc --noEmit` (no hay script)
- Tests: `npm test` (node + stubs, sin base ni red; no cubren páginas). E2E: `npm run test:e2e`.
- ESLint ya trae warnings/errores viejos en `e2e/`, `tests/` y `productos-cliente.tsx`: **no son de los cambios nuevos**.

## Migraciones: no se aplican desde acá

- No hay Supabase CLI linkeado ni credenciales de base: **no podés ejecutar DDL**.
- Escribí `supabase/migrations/AAAA..._nombre.sql`, commiteálo y **pedile al usuario que lo corra en el SQL editor**.
- El código debe tolerar que la columna todavía no exista (reintentar sin ella ante `42703`/`PGRST204`): el deploy suele ir antes que la migración.
- **Ya aplicadas en producción (Ly las corrió en el SQL Editor)**: `20261117_efecto_costo.sql`,
  `20261119_precio_auto_en_alta.sql`, `20261119_proveedor_columnas_y_costo.sql`.
  No volver a pedir que las corran.

## Reglas de negocio (las que más se rompen)

- Costo del producto: `precios.costo_unitario`. `v_costos_comprobante` usa `importe_total / cantidad / factor_unidad`.
  **No restar el descuento otra vez**: en varios proveedores el precio ya viene con descuento y el papel cobra bruto.
  `aplicar_costos_comprobantes` **solo aplica costos que suben** (o si el actual es 0): las bajas requieren decisión.
- `resolver_comprobante` tiene **una sola firma** con `p_costo` (6 parámetros). Si aparece la vieja de 5,
  PostgREST da *"Could not choose the best candidate function"* → correr
  `supabase/migrations/20261119_drop_resolver_overload.sql`. Al aprobar con el efecto activo
  aplica cuenta corriente, stock (si `p_stock`) y **costos del comprobante** (si `p_costo`), y estampa `confirmacion_costos`.
- Efectos por proveedor × tipo: `regla_impacto_proveedor` (acciones `suma|resta|sin_accion` para
  `accion_cta_cte`, `accion_stock`, `accion_costo`). Se fijan con `fijar_accion_proveedor_tipo`
  (7 parámetros; `p_accion_costo` al final) vía `/api/revision/accion`.
- `cuentas_proveedor.saldo_deuda` es la deuda (positivo). `movimientos_cuenta_proveedor.saldo_resultante` mezcla
  signos históricos: **no lo uses para calcular saldos**. `cuentas_proveedor.fecha_actualizacion` es la "Fecha del saldo".
- Stock: las compras quedan en `ingresos_sin_confirmar` hasta confirmar; las ventas sí restan.
  **Toda modificación de stock desde la web es una confirmación**: usar el RPC
  `confirmar_stock_real(p_id_producto, p_cantidad, p_nota)` (marca `stock_confirmado_at` y deja auditoría),
  nunca un update directo a `productos.stock_actual`.Los productos sin modificar se van confirmando a medida que se cargan.
  `configuracion.allow_overselling` (default true) permite vender en negativo.
- Los productos **fraccionados hijos** no tienen stock propio: se muestra el del padre. "Solo fraccionados"
  es un **filtro**, no una sección, y muestra padres e hijos.
- PostgREST corta en 1000 filas: paginá con `lib/supabase/todo.ts` (`traerTodo`).
- Vistas con `security_invoker` + RLS y subconsultas pueden pasar el statement timeout (~8 s) desde el navegador.
  Si pasa, leé en el servidor (ver `app/panel/ingreso/comprobantes/page.tsx`).

## Panel configurable (19/11/2026)

La UI se arma desde el **Armador de vistas** (`/panel/laboratorio/vistas`), con 6 pestañas:
**Producto (43 columnas) · Ingresos (30) · Lista (25 + checkbox) · Proveedor (14) · Tienda · Secciones (14) · Panel · Menú (13)**.

- Todo arranca **apagado** (`[]`). Cada columna tiene: activa, **editable**, **Pública / Solo admin** y orden ↑↓.
- Configuración persistida en `configuracion`, claves `vistas_columnas_<tabla>` (JSON).
  API: `app/api/admin/vistas-columnas/route.ts` (GET/PUT). Hook cliente: `lib/use-columnas.ts`.
  Catálogos: `lib/vistas-columnas.ts`. El menú y la tienda leen la config en servidor; al guardar el menú se
  llama a `router.refresh()` para no depender de F5 (Next cachea el layout).
- Vistas nuevas (config-driven): `/panel/vistas/producto`, `/ingresos`, `/lista`, `/proveedor`.
  También están como entradas del menú. Reglas: calculadas (`Imp*`, `Act*`, `...Act`, márgenes, total, compra)
  y auditoría (fechas, usuario) **nunca se editan**. Vencimiento usa `components/panel/FechaCompacta.tsx`
  (click abre el calendario nativo: con fecha muestra solo la fecha, sin fecha muestra el ícono 📅).
  La celda Imagen es compacta: al hacer clic abre "cargar URL o subir imagen" (API
  `/api/admin/productos/imagen`, bucket público `portada`); sin imagen muestra `/logo.png`.
  La columna Fracciones muestra casillas x1/x3/x5 y crea la presentación con `/api/stock/nuevo`.
- **Flujo de carga**: `/panel/cargadedocumentos` elige Tipo (Comprobante → Ingresos / Lista de precios → Listas),
  proveedor y archivo. Comprobante crea borrador y continúa en `/panel/ingreso/revision/[id]` (botón **Completar**
  = aprobación final; **Guardar cambios** es parcial). **Borrar** elimina borrador + renglones + imagen del bucket
  y marca `archivos_procesados` como `procesado` para evitar reimportar; **nunca toca el original en Drive**.
  Lista usa el modal `app/panel/proveedores/cargar-lista.tsx` (simular → vincular → aplicar) y escribe
  `historial_costos_producto` (`tipo_fuente='lista'`).

## Git y PRs

- La carpeta principal suele tener **cambios sin commitear del usuario** y estar atrás de `origin/main`.
- No trabajes ahí: `git fetch` y creá un worktree desde `origin/main`
  (`git worktree add ../wt-x -b feat/x origin/main`); PR con preview; el merge deploya solo.
- PRs recientes mergeados: #99 (vistas/armador), #103 (fix caché menú), #104 (vistas en menú + conexión de carga).

## Estructura

- `app/panel/*`: panel real (layout con permisos). `app/admin/*`: rutas viejas, sólo redirects.
- `app/api/*`: route handlers; validan con `usuarioActual()` (`lib/supabase/server.ts`).
- `lib/scripts/procesar-comprobante.ts`: cadena completa de un comprobante (duplicados, cuadre, aprobación,
  cuenta corriente, stock, costos).
- Pantallas en prueba: `app/panel/laboratorio`. Permisos: `lib/secciones.ts` + `perfiles.permisos`.
- Tienda pública: `components/tienda.tsx` + `components/tienda/panel-lateral.tsx`; secciones en
  `lib/secciones-tienda.ts`; catálogo compartido por token en `/catalogo/[token]`
  (misma plantilla que el HTML descargable, `lib/catalogo-html.ts`).

## Entorno

- `.env.local` tiene `SUPABASE_SERVICE_ROLE_KEY` y tokens: no imprimir ni commitear.
- La base de `npm run dev` **es la de producción**: cualquier escritura es real.
- **Drive**: la web NO puede leer/escribir Drive (Vercel no tiene credencial de Google usable). Los CSV
  escaneados se cargan con el modal de lista desde el equipo local; los originales quedan en Drive intactos.
- La memoria de operaciones está en `../DtupAgent` (`GLM-5.3FlashFree/costos-web.md`, `inventario-vistas.md`,
  `registro de carpeta.md`). Registrá ahí todo cambio relevante.
