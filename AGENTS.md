<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# DTup Web — guía para agentes

Next 16 (App Router) + React 19 + Supabase (`dtup-petshop`). UI/español es-AR, montos con `Intl`. Deploy: merge a `main` → Vercel. `CLAUDE.md` es solo `@AGENTS.md` (no duplicar).

## Comandos

- `npm run dev` · `npm run build` · `npm run lint` · typecheck: `npx tsc --noEmit` (sin script).
- `npm test` corre **7 de 10** archivos (`tests/prueba-*.mts`): faltan `prueba-normalizar-numero` y `prueba-revision-accion`. Para uno solo:
  `node --no-warnings --import ./tests/resolver-next.mjs tests/<archivo>.mts` (resolver de mocks, sin base/red).
- E2E: `npm run test:e2e` (Playwright). ESLint tiene errores/warnings viejos en `e2e/`, `tests/`, `productos-cliente.tsx`: no son regresiones.
- Cron Vercel (`vercel.json`): reposición 13:00 diario, backup lunes 06:00.

## Migraciones / base

- No hay Supabase CLI linkeado: **no ejecutar DDL**. Escribir `supabase/migrations/AAAA...sql`, commitear y pedir al usuario que lo corra en el SQL Editor. El deploy suele ir antes: tolerar `42703`/`PGRST204` si falta una columna.
- **Aplicadas por Ly (no volver a pedir)**: `20261117_efecto_costo`, `20261119_precio_auto_en_alta`, `20261119_proveedor_columnas_y_costo`, `20261119_drop_resolver_overload`, `20261119_fix_confirmacion_costos`, `20261119_costo_base_e_iva`, `20261119_quitar_trigger_precio_auto`.
- **Aplicada y verificada (20/11)**: `20261119_v_costos_comparar_base.sql` — `v_costos_comprobante.costo_actual = coalesce(costo_base, costo_unitario)` (X, no el Total Y), conservando `descuento_pct` y el filtro `>= 5` de la vista real.
- **Aplicada y verificada (10/12, no volver a correr)**: `20261120_recalcular_en_aprobacion.sql` — estuvo marcada "pendiente" por error: ya estaba aplicada antes de `20261121` (que la exige). Al Aprobar con "Aplica costos" y al vincular/confirmar, escribe `productos.costo_base` (X) y recalcula Total Y + precios (incluidos los hijos) con `recalcular_producto`. También recrea `v_costos_bajaron`/`v_costos_subieron` para comparar contra X (`costo_base`) y no contra Y (antes marcaban −17,4% falso por el IVA). Verificado en la base: `resolver_comprobante` y `aplicar_costos_comprobantes` escriben `costo_base` y llaman a `recalcular_producto`; las vistas comparan contra `costo_base`. **Ojo**: hoy NO se vuelve a correr — `20261207_descuentos_cascada` ya reemplazó `recalcular_producto` (cadena D-01/D-02/D-03) y `20261208_efectos_editables` reemplazó `aprobar_comprobante`; correr la de 20261120 pisaría esas versiones.
- **Aplicada y verificada (10/12)**: `20261208_hash_archivo.sql` — columna `hash_archivo` (SHA-256 del archivo) e índice en `comprobantes_compra` (verificado en la base).
- **Aplicada y verificada (10/12)**: `20261209_corregir_efectos_completo.sql` — `corregir_impacto_comprobante` de 7 args (`p_pisa_regla` default false): botón «Corregir efectos» de la pantalla completa; aplica/revierte cuenta, stock y costo por el neto real, sin pisar la regla del proveedor.
- **Aplicada y verificada (10/12)**: `20261210_corregir_efectos_libre.sql` — reemplaza a la anterior (9 args): los efectos se eligen **libremente por comprobante** (`p_cta_accion`/`p_stock_accion` = suma/resta/sin_accion; la regla es solo sugerencia y la elección queda en `efecto_*`) y sin regla ya no bloquea (fallback por tipo). Verificado en la base (firma con `p_cta_accion`) y en pantalla con el 849.
- **Aplicada y verificada (21/12)**: `20261221_corregir_efectos_signo_renglones.sql` — parte de la definición EN VIVO de `corregir_impacto_comprobante` y le agrega: cambio de signo de la cuenta ya aplicada (deshace y aplica en un paso) y freno «Faltan renglones…» al prender stock o costo sin renglones vinculados. Respaldo de la versión anterior en `configuracion.respaldo_fn_corregir_impacto_20261221`. Probada en una transacción revertida: prender/apagar cuenta, stock y costo deja todo igual.
- **Aplicada y verificada (27/11)**: `20261128_reglas_unicas.sql` — `regla_impacto_proveedor.accion_*` pasa a ser la única fuente de efectos (NOT NULL + CHECK); trigger `calc_imputa_cta_cte`, `signo_cta_cte_comprobante`, `corregir_impacto_comprobante` y `fijar_accion_proveedor_tipo` (una sola firma, 7 args) leen solo la regla. Sin regla = sin efecto.
- **Aplicada y verificada (27/11)**: `20261129_aprobar_unico.sql` — crea `aprobar_comprobante(p_id, p_aprobar, p_nota, p_sin_costo)`: **única** función de Aprobar. SÍ = APROBADO + cta cte (`aplicar_cta_cte` de ese comprobante) + stock por ítem (marca `comprobante:<id>:item:<id>`, suma o resta) + costo (solo si sube o no había; las bajas vuelven en `bajas`), todo según `regla_impacto_proveedor.accion_*` y en una transacción. NO = REVISAR sin efectos. Sin la migración, la web responde 409 con la ruta.
- **Aplicada y verificada (07/12)**: `20261208_efectos_editables.sql` — `drop function` de la firma de 4 args y nueva `aprobar_comprobante(..., p_cta, p_stock, p_costo)` (única firma, 7 args): los efectos se precargan desde la regla pero la pantalla puede cambiarlos por comprobante (NULL = regla). El signo de cuenta lo sigue resolviendo `signo_cta_cte_comprobante` (regla o `tipos_comprobante.movimiento`); el de stock lo fija la pantalla (sin regla: comprobante suma, nota/recibo resta).
- `precios.costo_unitario` guarda el **Total Y**; los hijos fraccionados llevan `productos.costo_base = Y del padre / contenido × fracción` (no se recalcula con su propio X).
- `resolver_comprobante` tiene **una firma** (6 parámetros, `p_costo` al final). Si reaparece la de 5 → PostgREST: *"Could not choose the best candidate function"*. Desde el paso 3 la web **no la usa** (queda en la base). `corregir_impacto_comprobante` sí la usa la web: botón «Corregir efectos» (`POST .../corregir-efectos`, migración `20261209`).
- `confirmacion_costos` es **jsonb**, no timestamp (hook del efecto Costo escribe un objeto).
- `trg_precio_venta_auto` fue **retirado**: ningún trigger recalcula precios. La única regla es el módulo de cálculo.

## Cálculo único de costos (regla de Ly, no reimplementar)

`lib/calculos-costos.ts` — X = costo **sin descuento, sin IVA, sin P.IIBB, sin P.IVA** (guardado en `productos.costo_base`; `iva_pct` default 21 editable):

```
ImpDesc = X·D%   ImpIva = X·I%   ImpIIBB = X·IB%   ImpPiva = X·PI%
Total Y = X − ImpDesc + ImpIva + ImpIIBB + ImpPiva
Precio  = ceil((Y·(1+margen%)) / 100) · 100     (830→900, 940→1000)
```

- **`precios.costo_unitario` guarda Y (con impuestos)**; la comparación de comprobantes usa `costo_base`.
- Vistas nuevas (`/panel/vistas/producto|ingresos|lista`) y la revisión usan `calcular()`. Margen FUENTE ÚNICA: `margenes_categoria` (por `es_fraccion`/`cantidad_fraccion`/`tipo_fraccion`, **nunca por el nombre**).
- Hijos fraccionados: precio = `Total del padre / contenido × fracción` (ej. padre 7,5kg → x1/x3/x5). No se les aplica margen aparte.
- Escritura: `POST /api/admin/productos/recalcular` (`{id_producto, X, descPct, ivaPct, piibbPct, pivaPct}`, `simular:true` no escribe) graba Y, precios con ceil-100, base e IVA%, y auditoría. Al **aprobar/vincular un comprobante** la función `recalcular_producto` (SQL) hace lo mismo desde `items_compra` (X = costo del renglón, sin pisar el descuento del producto).
- `aplicar_costos_comprobantes` **solo aplica costos que suben** (o si el actual es 0): compara contra `costo_base` y las bajas requieren decisión.

## Reglas de negocio críticas

- **Aprobar único**: todo botón de aprobar va a `POST /api/admin/comprobantes/[id]/aprobar` (`{aprobar, nota, paso:1, previa_costos}`) → `aprobar_comprobante`; `procesar-comprobante` (Cargar comprobante) también. El `PUT /api/admin/comprobantes/[id]` ya **no** acepta `estado` ni `imputa_*` (400). Las grillas muestran el estado + botón Aprobar; los efectos se ven/cambian solo como regla. `/confirmar` y `/api/revision/aprobar` quedaron apartados en `app/panel/laboratorio/_guardados`.

- Efectos por proveedor × tipo: `regla_impacto_proveedor` (`accion_cta_cte` y `accion_stock` = `suma|resta|sin_accion`; `accion_costo` es binario: `suma` = Sí aplica costo, `sin_accion` = No; el costo aplicado es el costo base limpio, sin descuento, IVA ni percepciones), vía `fijar_accion_proveedor_tipo` (7 args) desde `/api/revision/accion`.
- `cuentas_proveedor.saldo_deuda` es la deuda (positivo); `movimientos_cuenta_proveedor.saldo_resultante` mezcla signos → no usar para saldos. `fecha_actualizacion` es la "Fecha del saldo".
- Stock: toda modificación desde la web es **confirmación** → RPC `confirmar_stock_real(...)` (marca `stock_confirmado_at`), nunca update directo. Hijos muestran el stock del padre. "Solo fraccionados" es filtro y muestra padres e hijos.
- PostgREST corta en 1000 filas: `lib/supabase/todo.ts` (`traerTodo`). Vistas con `security_invoker`+RLS pueden timeout (~8 s): leer en servidor.

## Panel configurable y flujo de carga

- **Armador** `/panel/laboratorio/vistas`: 6 pestañas (Producto 43, Ingresos 30, Lista 25+☑, Proveedor 14, Tienda·Secciones 14, Panel·Menú 13). Todo apagado por defecto; columna = activa/editable/Pública-Solo admin/orden. Config en `configuracion` (`vistas_columnas_<tabla>`); API `app/api/admin/vistas-columnas`; catálogos `lib/vistas-columnas.ts`; hook `lib/use-columnas.ts`. Menú/tienda leen config en servidor → `router.refresh()` al guardar el menú (Next cachea el layout). **Falta pestaña de Comprobantes.**
- Vistas nuevas config-driven: `/panel/vistas/producto|ingresos|lista|proveedor` (en el menú). Calculadas y auditoría nunca editables. `FechaCompacta` = calendario al clic; imagen compacta con carga URL/archivo (`/api/admin/productos/imagen`, bucket `portada`). No tocar la vista vieja `/panel/productos` (Producto venta) salvo pedido explícito.
- **Carga**: `/panel/cargadedocumentos` elige Comprobante (borrador → `/panel/ingreso/revision/[id]`; **Completar** aprueba, Guardar cambios no) o Lista (modal `cargar-lista.tsx`: simular→vincular→aplicar → `historial_costos_producto`). Borrar borra borrador+renglones+imagen y marca `archivos_procesados` procesado; **nunca el original de Drive**. La carga manual no corre OCR (Gemini corre solo por Drive/Apps Script).

## Git / entorno

- La carpeta principal `C:\Users\Ly\DTupWeb\dtup-web` tiene WIP del usuario: **no trabajar ahí**. `git fetch` + `git worktree add ../wt-x -b feat/x origin/main`; PR con preview; merge solo con autorización.
- `.env.local`: service role y tokens (no imprimir/committear). `npm run dev` apunta a **producción**: cualquier escritura es real.
- **Secretos de IA por plataforma (ojo)**: `GROQ_API_KEY` y `GEMINI_API_KEY` están en **Vercel** (`dtup-web`, tipo *sensitive*: el valor no se puede leer ni por API ni por CLI, solo lo ve el runtime). El **Worker `tablero` NO comparte esas variables**: verificado 11/12 tiene `ANTHROPIC_API_KEY` y (desde el 11/12, pegada por Ly) `GROQ_API_KEY`; `GEMINI_API_KEY` no está en el Worker y no hace falta (Gemini va por la Edge Function `leer-documento`). «Extraer» (`/extraer`) usa la cadena Groq texto/visión → Gemini → Anthropic **con validación de cuadre**: la lectura solo se acepta si suma de ítems ≈ subtotal (con tolerancia de bonificaciones) y subtotal+IVA+percepciones ≈ total; si no, sigue la cadena y gana la más completa. Ojo: Groq texto puede perder renglones del final (pasó en el 850: 6/8) — por eso la validación; y los modelos de visión de Groq cambiaron (Llama 4 Scout/Maverick retirados 2026; vigente `qwen/qwen3.8-27b`, configurable con `GROQ_VISION_MODEL`). No re-subir placeholders `[SENSITIVE]` como secret.
- **Drive**: la web **sí** lee y escribe Drive con el OAuth del administrador (scope `drive` completo). El refresh token queda **cifrado** en la tabla `configuracion` (clave `google_drive_refresh_token`, cifrado AES-256-GCM con llave derivada del service role) cuando se autoriza en `/api/admin/drive/oauth/start` → no hay que pegar nada en Vercel. La callback de OAuth debe estar registrada como URI de redireccionamiento en el cliente OAuth de Google Cloud: `https://detodounpoquito.vercel.app/api/admin/drive/oauth/callback`. Sin ese registro, Google devuelve `redirect_uri_mismatch`. También está registrada la del Worker: `https://tablero.detodounpoquito-ly-0cf.workers.dev/api/admin/drive/oauth/callback`. Google Auth Platform (proyecto DTup) está **En producción** desde 08/12/2026 → el refresh token ya no vence a los 7 días (si la app volviera a «Prueba», vuelve ese límite y hay que re-autorizar). Secrets del cliente actual (`486873262839-np69…`): `****Nvxw` en el Worker `tablero` y `****wU_8` habilitado sin uso; los envs `GOOGLE_OAUTH_*` de Vercel `dtup-web` apuntan al mismo par (antes eran de un cliente ya borrado). La pantalla «Google no ha verificado esta aplicación» al autorizar es normal con el scope `drive` restringido: no bloquea mientras no haya más de 100 usuarios.
- **Listas de precios por proveedor**: `lib/listas-proveedores.ts` tiene el encabezado real de las 22 listas (columnas, cuál es **X**, si X trae IVA, formato del OCR y los descartes). La pantalla `/panel/laboratorio/listas-drive` (GET = plan, POST = aplica) crea `Listas/Descartes/`, mueve ahí las listas viejas y deja un `_encabezados.json` por proveedor. `POST /api/admin/drive/listas/sincronizar?proveedores=<nombre>` (admin). Para los CSV sueltos, la carga manual sigue siendo desde el equipo: los originales de Drive quedan intactos.
- Memoria de operaciones en `../DtupAgent` (`GLM-5.3FlashFree/costos-web.md`, `inventario-vistas.md`, `registro de carpeta.md`): registrar ahí los cambios relevantes.
