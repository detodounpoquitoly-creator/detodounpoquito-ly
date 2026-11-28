# Memoria técnica: estado del sistema

Proyecto: DTUP-WEB (Next.js + Supabase, proyecto `dtup-petshop`, id `dmnqrjuhqeranentmnsb`).
Última actualización: 2026-11-01. Rama: `main`.

## 1. Campo EAN (`codigo_ean`)

- **Base de datos:** `productos.codigo_ean` (text, nullable) con índice parcial `productos_codigo_ean_idx`. Migración en `supabase/migrations/20261101_productos_codigo_ean.sql`. Aplicada en producción.
- **Formulario:** `components/panel/ProductoForm.tsx` tiene el campo "Código EAN" (opcional, texto simple). Se muestra en las dos vistas (`stock` y `gestion`).
- **API:** `POST /api/stock/nuevo` guarda `codigo_ean` (vacío se guarda como `null`).
- **Matcheo por EAN (prioridad 1):**
  - Importación de listas (`lib/scripts/importar-lista.ts`): el código de la fila se compara con `codigo_ean` antes que alias y código de comprobante. El vínculo queda como `vinculo: "ean"`.
  - Edge Function `procesar-comprobante`: el código del ítem se compara con `codigo_ean` antes que el alias de proveedor.
- **Pendiente:** el campo EAN no está en la edición de productos. La edición usa `productos-cliente.tsx` y no `ProductoForm`.

## 2. Edge Function `procesar-comprobante`

- **Versión desplegada:** v25 en Supabase, `verify_jwt: false` (la función valida el header `x-ingesta-secret`).
- **Contenido:** igual al repo en `supabase/functions/procesar-comprobante/index.ts` (commit `23286dc`).
- **Reglas:**
  - `procesado` solo si el comprobante cuadra (≤3%) y todos los ítems tienen producto. Si no, queda en `revision`.
  - El comprobante se inserta con `id_archivo_drive` (columna existente en producción).
  - Matcheo: EAN primero, después alias.
- **Verificación:** sin credenciales responde `401`.

## 3. Impacto por proveedor y comprobantes

- **Modelo:**
  - `proveedores.documento_cta_cte` (FACTURA o REMITO) define si el proveedor imputa cuenta corriente. Ya existía.
  - `proveedores.afecta_stock` (boolean, default `true`) es nuevo. Migración `20261101_impacto_por_proveedor.sql`.
- **Trigger `calc_imputa_cta_cte`:** asigna valores por defecto al crear o cambiar un comprobante. Las notas de crédito nunca impactan stock.
- **Función `resolver_comprobante(p_id, p_accion, p_nota, p_cta_cte, p_stock)`:**
  - Permite administradores y usuarios con `tiene_permiso('compras')`.
  - Al aprobar con cuenta corriente: genera DEBITO (factura) o CREDITO (nota de crédito), actualiza `cuentas_proveedor`, y marca `archivos_procesados` como `impactado`.
  - No duplica si ya existe un movimiento con el mismo número o con `COMP_<id>`.
- **Pantalla `components/panel/ComprobantesRecibidos.tsx`:**
  - Cada comprobante pendiente muestra dos casillas: Cuenta corriente y Stock. Arrancan con los valores del proveedor y se pueden cambiar por comprobante.
  - El botón "Aprobar y aplicar impacto" llama a `resolver_comprobante`.
  - "En revisión" muestra los comprobantes en `CARGADO` o `REVISAR`. Los aprobados van a "Procesados".
- **Pantalla `RevisionComprobantes` (admin):** usa la misma función, pero **no se le agregaron las casillas**. Pendiente.
- **Formulario de proveedores** (`app/panel/proveedores/page.tsx` y `PUT /api/admin/proveedores/[id]`): permite editar `documento_cta_cte` y `afecta_stock`.

## 4. Estado de cuentas corrientes

- **Verificación en solo lectura** (`supabase/auditorias/cuentas_proveedores.sql`):
  - Comparación de `cuentas_proveedor.saldo_deuda` contra la suma firmada de movimientos (DEBITO suma; CREDITO y PAGO restan).
  - Comprobantes aprobados sin movimiento: 0.
  - Después de la corrección de ID 16, **0 proveedores desfasados** en toda la base.
- **Distribuidora Urquiza (ID 16):**
  - Causa del desfasaje de $1.652,16: el movimiento **ID 561** (CRÉDITO $826.000,00, "EN REVISIÓN - Pago via Efectivo", 29/10/2026). Su `saldo_resultante` se calculó como si el pago fuera de $824.347,84.
  - Corrección aplicada: se recalcularon los `saldo_resultante` desde el ID 561 y `saldo_deuda`. Resultado: `saldo_deuda` = −$1.652.079,67 = suma de movimientos. Diferencia $0,00. Saldo del 561: −$1.267.971,67.
  - **Supuesto:** el pago real fue de $826.000,00. Si fue de $824.347,84, la corrección hay que revertirla. El saldo original era −$1.650.427,51.
  - **Pendiente:** las sumas de `pagos_proveedor` ($2.476.255,45) y de movimientos PAGO ($3.339.221,97) del proveedor no coinciden. Hay $862.966,52 de PAGO sin fila en `pagos_proveedor`. No se investigó.
  - **Pendiente:** los `saldo_resultante` de los movimientos anteriores al 561 tienen saltos. No afectan el saldo final, pero sí la columna del historial.
- **Distribuidora Erre S.R.L. (ID 13):** saldo cuadrado (diferencia $0,00). Sus tres pares DÉBITO/CRÉDITO son facturas pagadas en efectivo el 29/10/2026 (refs. 0101-00242675, 0101-00244202, 0101-00244516). La diferencia de $0,01 del tercer par es redondeo.
- **Movimientos "EN REVISIÓN" de Urquiza:** IDs 370, 371, 542 y 561. Los cuatro tienen su fila en `pagos_proveedor` y no son duplicados. El texto "EN REVISIÓN" es solo una etiqueta del concepto.

## 5. Pendientes

1. Confirmar el importe real del pago ID 561 (Urquiza): $826.000,00 o $824.347,84.
2. Investigar los $862.966,52 de PAGO de Urquiza sin fila en `pagos_proveedor`.
3. Agregar las casillas de Cuenta corriente y Stock a `RevisionComprobantes`.
4. Agregar el campo EAN a la edición de productos.
5. Unificar los formularios de alta y edición de productos (sesión aparte; `ProductoForm` solo cubre alta).
6. Revisar los saltos de `saldo_resultante` anteriores al 561 en Urquiza.
7. Verificar en Vercel que el último deploy de `main` haya terminado. Vercel despliega solo con cada push; no se fuerza un redeploy.

## 6. Commits relevantes

- `222d682`: estado `impactado` y tabla `listas_importadas`.
- `c184f2a`: `marcar_archivo_impactado` (reemplazada después).
- `b2f7630`: impacto por proveedor y casillas en `ComprobantesRecibidos`.
- `23286dc`: campo EAN y matcheo por EAN.
- `566c9cf`: consulta de auditoría con nombres de proveedor.

## 7. Notas de seguridad

- Advisors de Supabase: RLS deshabilitado en `tipos_comprobante`, `avisos` y `mp_transacciones`. Funciones `SECURITY DEFINER` ejecutables por `anon`. Protección de contraseñas filtradas deshabilitada. Son avisos previos a esta sesión.
- `marcar_archivo_impactado` fue eliminada en la migración `20261101_impacto_por_proveedor.sql`.
