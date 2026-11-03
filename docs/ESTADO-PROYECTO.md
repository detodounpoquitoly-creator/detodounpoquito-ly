# Estado del proyecto dtup-web

**Fecha:** 2026-11-03
**Rama:** `main` (sincronizada con `origin/main`)
**Prueba:** dev local en `http://localhost:3000`, con la sesión de administrador ya abierta en el navegador integrado. No se escribieron datos en la base, no se aplicaron migraciones y no se confirmó ningún cambio de estado sobre datos reales. Producción no se tocó.

---

## 1. Commits estables (`git log`)

```
3cf02fb chore: notas de proyecto y configuración local de Claude
a78bc2a chore: migración cta cte para pagos, transferencias y recibos (sin aplicar)
f6c3c6a feat: Drive — grilla de comprobantes editable (Estado, Stock, Cuenta corriente) con filtro automático por proveedor
9202e17 fix: productos — Categoría después de Nombre (w-36 fijo), fraccionados de químicos y anchos de percepción/retención
ffe882c feat: grilla de comprobantes con Estado, Stock y Cuenta editables
92f3216 feat: botón Actualizar carpeta procesa comprobantes (texto PDF + Groq + cargar_comprobante_json)
d11f737 chore: migración descuento_pct en productos (ya aplicada en dtup-petshop)
d555a9f fix: etiquetas fraccionadas en un solo ticket (padre, precio del bulto y x1/x3/x5)
3abfb48 feat: lectura de Drive con OAuth del administrador (fallback a cuenta de servicio)
ae88b5e fix: credencial de Google acepta GOOGLE_SERVICE_ACCOUNT (nombre cargado en Vercel)
```

---

## 2. Resultado de la prueba por módulo

### Productos (`/panel/productos`): funciona, con una falla de layout y un error de consola

**Qué se ve y qué funciona**
- Carga con la sesión de administrador (sidebar "Ly · administrador"). Muestra 1852 productos.
- La columna **Categoría** está después de **Nombre** y tiene 144 px de ancho (`w-36`), como indica el commit `9202e17`.
- Columnas presentes: Stock, Nombre (Código), Categoría, Costo s/IVA, Desc. %, Perc. % (48 px), Ret. % (42 px), IVA, Costo c/IVA, Cant., Presentaciones, Imagen, Acciones.
- Fraccionados visibles como filas padre/hija (ej.: `4 Huellas - Adulto 20Kgrs — 3 kg`, `— 5 kg`, `— x1`).

**Qué falla**
- **Scroll horizontal de página a 1024 px:** `scrollWidth` 1319 frente a `clientWidth` 1009. La tabla tiene su propio contenedor con `overflow-x: auto`, pero el `<main>` (`flex-1 p-6`) no se achica y llega a `right: 1710`. La barra de botones (Conteo, + Nuevo producto, Etiquetas, Catálogo, Oferta) también se sale del ancho. Probable causa: falta `min-w-0` en el contenedor flex de `main`.
- **Error 500 en consola:** `Could not find the function public.get_low_stock_products without parameters in the schema cache` (ver sección de fallas).

**No probado:** editar o guardar una fila, cambiar Categoría, y verificar los valores de Perc./Ret. dentro de las celdas (solo se revisaron los encabezados y anchos).

### Etiquetas (`/panel/etiquetas`): funciona en el caso de fraccionados

**Qué funciona**
- Filtro Tipo: Todos / Fraccionados / Sin fraccionar.
- Con Tipo = Fraccionados, la búsqueda "4 Huellas" lista un renglón por producto padre con sus precios x1 / x3 / x5.
- Al agregar `4 Huellas - Adulto 20Kgrs`, la lista de etiquetas pasa a **1 ticket** con el texto: `Ticket con 3 presentaciones: x1 $3.600 · x3 $6.800 · x5 $10.800`. Esto cumple "un ticket por producto fraccionado".
- Vista previa del ticket con medidas, letra y precio público.

**Qué falla**
- Error 500 con `get_low_stock_products` (igual que en el resto de los módulos).
- La consola de Next muestra el indicador "1 Issue" (ver sección de fallas).

**No probado:** "Generar PDF". Descargar un archivo requiere permiso explícito, así que no se generó.

### Compras (`/panel/compras`): existe y carga

- La vista existe. Tiene "Nuevo comprobante" (tipos Factura, Nota de Crédito/Débito, Remito, Presupuesto, Pedido, Ticket, Recibo, Pago, Transferencia), la tabla de comprobantes y el enlace "Mapeo de ítems" / "Revisión de comprobantes".
- Al cargar en frío, durante unos segundos muestra "Todavía no hay comprobantes". Después de esperar 3 s muestra **43 filas** (ej.: `30/10/2026 · Nestlé Argentina S.A. · Factura A · 0388-00406124`). **No es un bug**: es estado de carga, no una lista vacía.
- Las filas tienen botones Editar / Borrar.

**Qué falla**
- Error 500 con `get_low_stock_products`.

**No probado:** crear, editar o borrar comprobantes. Corresponde hacerlo con datos de prueba y con permiso.

### Drive / Comprobantes (`/panel/drive`): funciona

**Qué funciona**
- Columnas: Fecha ▼, Proveedor, Tipo, Número, Estado, Stock, Cuenta corriente, Importe. Coinciden con lo pedido.
- Total: 921 registros.
- Estado (Pendiente / Aprobado) y Stock (Suma / Resta / Sin acción) son desplegables en facturas. En PAGO, CREDITO y DEBITO aparece "Movimiento" con "—".
- **Filtro por proveedor automático:** al elegir "Distribuidora Urquiza" la lista se filtró al instante. No hay botón "Filtrar". Solo aparece "Limpiar".
- Número con prefijo `EN REVISION -` en pagos y transferencias: consistente con la limitación de `cargar_comprobante_json` que describe la migración pendiente.
- Botones "Mapeo de ítems", "Revisión de comprobantes", "Actualizar carpeta" (no pulsado) e "Ingresos / Listas / Proveedores".

**Qué falla**
- Error 500 con `get_low_stock_products`.

**No probado:** cambiar Estado o Stock, y "Actualizar carpeta" (lee Drive y escribe en la base, así que no se pulsó).

### Ingreso (`/panel/ingreso`): funciona la búsqueda; no hay subvista de costos

**Qué funciona**
- Pantalla "Ingreso de mercadería" con buscador "Buscar producto por nombre o código".
- Búsqueda "4 Huellas" devuelve 8 resultados con stock. Los fraccionados aparecen marcados.
- Al elegir un producto muestra "Stock actual" y el botón "Ingresar mercadería". No se pulsó.

**Qué no se encontró**
- **No existe una subvista de costos** en `/panel/ingreso`. Tampoco aparece ningún selector de vista en la pantalla.
- En Drive, la pestaña **Ingresos** (`/panel/drive?tab=ingresos`) es otra cosa: listado de ingresos mapeados, con contadores "Ingreso mapeado 899 · Descartado 101 · Pendiente de mapear 0" y filtros Fecha (mes), Proveedor y Producto.
- Existe la ruta de API `app/api/admin/comprobantes/[id]/costos/route.ts`, que podría ser la "subvista de costos" si se refiere al costo de comprobantes. Hay que confirmarlo con Ly.

**Qué falla**
- Error 500 con `get_low_stock_products`.

**No probado:** "Ingresar mercadería" (escribe stock).

---

## 3. Módulos terminados

- **Etiquetas, ticket único por fraccionado:** verificado.
- **Drive / Comprobantes, columnas y filtro automático por proveedor:** verificado.
- **Productos, Categoría después de Nombre con ancho fijo:** verificado.
- **Compras, vista de comprobantes:** carga y muestra datos.
- **Ingreso, búsqueda de productos:** verificado.

## 4. Módulos con fallas

| # | Módulo | Falla exacta | Estado |
|---|---|---|---|
| 1 | Productos, Etiquetas, Compras, Drive, Ingreso | `500 Internal Server Error` y consola: `Error fetching low stock: Could not find the function public.get_low_stock_products without parameters in the schema cache` (se repite en cada carga) | **Abierta.** La función está definida en `supabase/migrations/20261031_low_stock_rpc.sql`. Hipótesis: esa migración no está aplicada en la base o PostgREST no recargó el schema cache. **No verificado** (no se consultó la base). |
| 2 | Productos | Scroll horizontal de página en 1024 px (`scrollWidth` 1319 > `clientWidth` 1009). El `<main>` no se achica. | **Abierta.** Probable falta de `min-w-0` en el flex. |
| 3 | Ingreso | No hay subvista de costos en `/panel/ingreso`. | **A aclarar con Ly** (puede ser otra pantalla). |
| 4 | Dev local | Indicador "1 Issue" de Next dev en todas las pantallas. | **Abierta.** Probable relación con la falla 1. Revisar el detalle en el overlay. |
| 5 | Compras | Aparenta lista vacía en la primera carga (segundos). | **No es bug**: carga asíncrona. |

---

## 5. Migraciones pendientes

- **`supabase/migrations/20261104_cta_cte_pagos_transferencias.sql`: NO APLICADA.** Espera confirmación de Ly.
  - Motivo: el trigger `calc_imputa_cta_cte` pone `imputa_cta_cte = false` para PAGO, TRANSFERENCIA, PRESUPUESTO, PEDIDO, TICKET y RECIBO%. Por eso una transferencia no impacta en la cuenta corriente del proveedor.
  - Cambios que propone: PAGO / TRANSFERENCIA / RECIBO* impactan como haber; `cargar_comprobante_json` registra esos tipos en lugar de mandarlos a `revision`; y una tabla de cruce recibo-transferencia con número de operación.
  - **Decisión pendiente de Ly:** confirmar que las **notas de crédito dejan de afectar stock**. Sin esa confirmación no se aplica.
  - Nota de contexto: `cta-cte-recibos-transferencias.md` en la carpeta de notas compartidas.
- **`supabase/migrations/20261031_low_stock_rpc.sql`:** verificar si está aplicada en `dtup-petshop` (ver falla 1). No es una migración nueva: es una verificación.

No se aplicó ninguna migración en esta sesión.

---

## 6. Variables de entorno requeridas

Solo nombres. Los valores nunca van en el repositorio ni en este documento.

**Requeridas por el ciclo de comprobantes y la lectura de Drive (lo pedido):**
- `GROQ_API_KEY`
- `GOOGLE_OAUTH_CLIENT_ID`
- `GOOGLE_OAUTH_CLIENT_SECRET`
- `GOOGLE_OAUTH_REFRESH_TOKEN`, **o bien** `GOOGLE_SERVICE_ACCOUNT` (o `GOOGLE_SERVICE_ACCOUNT_JSON`) como fallback

**Encontradas en el código y también necesarias:**
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` o `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `MP_ACCESS_TOKEN` (Mercado Pago)
- `VAPID_SUBJECT`, `VAPID_PRIVATE_KEY`, `NEXT_PUBLIC_VAPID_PUBLIC_KEY` (notificaciones push)
- `CRON_SECRET` (aviso de reposición)

**Opcionales (no verificado si tienen valor por defecto en código):**
- `IA_PROVEEDOR`, `GROQ_MODEL`, `GROQ_COMPROBANTES_MODEL`, `XAI_MODEL`, `ANTHROPIC_MODEL`
- `NEXT_PUBLIC_STOCK_API`

---

## 7. Próximos pasos (en orden)

1. **Verificar la falla `get_low_stock_products`** en `dtup-petshop`: ¿existe la función? Si falta, aplicar `20261031_low_stock_rpc.sql` o recargar el schema cache. **Requiere permiso de Ly** para tocar la base.
2. **Confirmar con Ly** que las notas de crédito dejan de afectar stock. Con esa confirmación, revisar `20261104_cta_cte_pagos_transferencias.sql` y aplicarla tras aprobación.
3. **Arreglar el scroll horizontal de Productos:** agregar `min-w-0` al contenedor flex de `main`, y revisar que la barra de botones haga wrap.
4. **Revisar el indicador "1 Issue"** de Next dev (detalle en el overlay).
5. **Aclarar la "subvista de costos" de Ingreso:** ¿es la pantalla de costos de comprobantes (`/api/admin/comprobantes/[id]/costos`) o algo que no existe todavía?
6. **Probar escritura con datos de prueba en localhost:** Estado y Stock en Drive, alta y edición en Compras, e "Ingresar mercadería" en Ingreso. Cada prueba con permiso de Ly.
7. **Probar la generación de PDF de Etiquetas** (requiere permiso para descargar el archivo).
8. **Producción:** solo lectura pública. No iniciar sesión.
