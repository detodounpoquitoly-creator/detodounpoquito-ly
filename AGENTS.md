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
- ESLint ya trae ~12 warnings en `app/panel/productos/productos-cliente.tsx` (variables sin usar, `<img>`): no son errores.

## Migraciones: no se aplican desde acá

- No hay Supabase CLI linkeado ni credenciales de base: **no podés ejecutar DDL**.
- Escribí `supabase/migrations/AAAA..._nombre.sql`, commiteálo y **pedile al usuario que lo corra en el SQL editor**.
- El código debe tolerar que la columna todavía no exista (reintentar sin ella ante `42703`/`PGRST204`): el deploy suele ir antes que la migración.

## Reglas de negocio (las que más se rompen)

- Costo del producto: `precios.costo_unitario`. `v_costos_comprobante` usa `importe_total / cantidad`.
  **No restar el descuento otra vez**: en varios proveedores el precio ya viene con descuento y el papel cobra bruto.
- En esta base `resolver_comprobante('APROBAR')` **ya imputa cuenta corriente** (`cta_cte_aplicada_at`),
  pero **no** aplica stock ni costos: van aparte (`ingresar_mercaderia` por renglón con la marca
  `comprobante:<id>:item:<id>` y `aplicar_costos_comprobantes`).
- `cuentas_proveedor.saldo_deuda` es la deuda (positivo). `movimientos_cuenta_proveedor.saldo_resultante` mezcla
  signos históricos: **no lo uses para calcular saldos**.
- Stock: las compras quedan en `ingresos_sin_confirmar` hasta confirmar; las ventas sí restan.
  `configuracion.allow_overselling` (default true) permite vender en negativo.
- PostgREST corta en 1000 filas: paginá con `lib/supabase/todo.ts` (`traerTodo`).
- Vistas con `security_invoker` + RLS y subconsultas pueden pasar el statement timeout (~8 s) desde el navegador.
  Si pasa, leé en el servidor (ver `app/panel/ingreso/comprobantes/page.tsx`).

## Git y PRs

- La carpeta principal suele tener **cambios sin commitear del usuario** y estar atrás de `origin/main`.
- No trabajes ahí: `git fetch` y creá un worktree desde `origin/main`
  (`git worktree add ../wt-x -b feat/x origin/main`); PR con preview; el merge deploya solo.

## Estructura

- `app/panel/*`: panel real (layout con permisos). `app/admin/*`: rutas viejas, sólo redirects.
- `app/api/*`: route handlers; validan con `usuarioActual()` (`lib/supabase/server.ts`).
- `lib/scripts/procesar-comprobante.ts`: cadena completa de un comprobante (duplicados, cuadre, aprobación,
  cuenta corriente, stock, costos).
- Pantallas en prueba: `app/panel/laboratorio`. Permisos: `lib/secciones.ts` + `perfiles.permisos`.

## Entorno

- `.env.local` tiene `SUPABASE_SERVICE_ROLE_KEY` y tokens: no imprimir ni commitear.
- La base de `npm run dev` **es la de producción**: cualquier escritura es real.
