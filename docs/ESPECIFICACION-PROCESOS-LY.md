# Procesos únicos: comprobantes, proveedores/saldos, stock/costos

## Contexto
Ly pide: tablas, procesos y tareas ÚNICAS, sin duplicados; definir qué info hay y preguntar el resto;
saldo inicial → movimientos → saldo final sin quedar a medias; "sin coincidencia" revisado una sola vez y guardado.
OJO: la copia local está 303 commits atrás de origin/main. El diseño y los cambios se hacen sobre origin/main (worktree).

## Lo que hay hoy (resumen del inventario)
- Cargar comprobante: 5 caminos (manual→procesarComprobante, POST /api/admin/comprobantes sin uso, Drive ciclo/fire, ciclo-nuevo sin uso, borrador).
- Aprobar: 5 caminos que hacen pasos distintos (/confirmar completo; resolver_comprobante solo; /api/revision/aprobar solo estado; selector de estado en grillas; EditarComprobante→corregir_impacto).
- Cta cte: 7 escritores, 3 saldos de partida distintos (saldo_deuda / último saldo_resultante / 0). No existe saldo inicial.
- Reglas de impacto en 5 lugares (proveedores.documento_cta_cte, regla.afecta_*, regla.accion_*, tipos_comprobante.movimiento, lib/tipos-comprobante.ts).
- Stock: 2 marcas (INGRESO por ítem / COMPRA por comprobante). Costos: 6 caminos.
- Alias: se pierde en 12 casos (crear producto no guarda alias; 1 alias por producto+proveedor; descartes no se recuerdan; normalización distinta; COINCIDE vs COINCIDENCIA).
- Basura: ciclo `_nuevo` (5 tablas + función), propuestas_mapeo, confirmaciones, tmp_ocr, registrar_compra, cargar_comprobante_compra, obtener_*, funciones de precio huérfanas, ~15 pantallas/rutas/componentes sin uso.

## Definido por Ly (2026-11-27)
- Saldo inicial: sale de la planilla de Ly (falta: ruta del archivo y fecha de corte).
- Aprobar = SÍ: cuenta corriente + stock + costo, todo según la regla del proveedor (y tipo). NO = nada.
- Sin coincidencia: se vincula UNA vez (buscando o con sugerido) y queda guardado.
- Grilla "MOVIMIENTOS / COMPROBANTES" (* = requerido), en este orden:
  IdComprobantes | Fecha | Fecha Comprobante | Tipo | Numero | Proveedor | Cuit | Subtotal | Descuento | IVA | Perc. IIBB |
  Perc. IVA | Total* | Efectos* (Cta*, Sto*, Cto*) | Nota | Estado | Modificacion (Fecha y hora, Usuario)
- "3.3 INGRESOS" (* requerido): *IdIngreso *IdProducto *Producto *ICantidad *UnitCosto *Descuento *Iva *PIibb *Piva
  *UnitTotal Vencimiento *Proveedor *Comprobante *Fecha Insumo *Estado *TipoComp *Total *Efecto *Sto *Cto Nota EAN *Usuario *FechaU
  Comparaciones: ActUnitCosto ActDescuento ActIva ActPIibb ActPiva ActUnitTotal ActIdProveedor
  - UnitCosto > ActUnitCosto → actualizar al finalizar en Panel Revisión (Confirmar).
  - UnitCosto < ActUnitCosto → aviso en Panel Revisión: Sugerencia / Actualizar / Descartar.
- Archivos (web o carpeta proveedores): ORIGINAL → ORIGINALOCR.CSV.
  1. Con confirmación de Lista o Comprobante Tipo + Proveedor + Fecha + Número → sigue.
  - Sin confirmación: CSV a "OCR para confirmar papelera"; ORIGINAL a "sin csv", se rehace su ocr.csv a raíz (reinicia en 1) y ORIGINAL a "OCR para confirmar papelera".
  2.1 Listas: Encabezado, Productos, Costos X; comparar BaseProductos = ListaProducto (o alias), BaseCostos X / ListaCosto X.
  2.2 Lista > Base → actualizar al finalizar en Panel Revisión (Confirmar). 2.3 Lista < Base → aviso: Sugerencia / Actualizar / Descartar.
- Carga de Documentos (archivo o cámara e imagen) → búsqueda de coincidencias por Proveedor, Tipo de Comprobante/Lista, Fecha, Número → tabla Ingresos (comprobante) o tabla Lista (lista, para comparar diferencias por producto).
- Nueva vista Productos, columnas en orden: Sku IdProducto Producto Costo Descuento ImpDesc Iva ImpIva PIibb ImpPIibb Piva ImpPiva
  Total StMin Ingresos Stock StockConfirmado Vencimiento Compra IdProveedor IdMarca IdCategoria MargPub MargRev MargOfe Cantidad
  IdUnidMed IdFracciones UnidFactor Web Imagen IdSeccion Descripcion PrecioPublico PrecioReventa PrecioOferta EAN UltimaModificacion
  Usuario Estado(Activo si/no) FechaAlta Borrar/Editar Insumo "Nombre en el Proveedor"
  Fórmulas: Costo = sin desc, sin IVA, sin PIIBB, sin PIVA. ImpDesc = Costo×D%.
  ImpIva / ImpPIibb / ImpPiva = (Costo o Costo−ImpDesc, según el comprobante)×%. Total = Costo − ImpDesc + ImpIva + ImpPIibb + ImpPiva. Costo Final = Total.
- CARPETA PROVEEDORES (Drive): https://drive.google.com/drive/folders/1nWyhew24-ncPnjTNdFjL24IkuRBl-C0N
  — una subcarpeta por proveedor (Indulimp, Nestle, Plasticos Sudamericanos, Productos Quimicos, Cromochemical, …; hay más páginas).
  El flujo ORIGINAL → ORIGINALOCR.CSV → confirmación corre sobre estas subcarpetas.
- Pendiente de preguntar al implementar: ruta y fecha de la planilla de saldos; cuándo la base del IVA/percepciones es Costo y cuándo Costo−Desc (¿dato del proveedor, del tipo o del papel?).
- Tabla Proveedor, columnas: IdProveedor | Proveedor | Cuit | Telefono | Celular | Mail | Contacto | Nota | Alta |
  Estado | Saldo | Fecha Modificacion | Usuario
- Además: "Comprobantes Tipos y Efectos" (reglas) y "Seleccionar productos" con Filtros y Check Productos.

## Pasos (en worktree desde origin/main, un PR por paso, migraciones las corre Ly)
1. Lista de borrado (tablas `_nuevo`, funciones/rutas/pantallas sin uso) → Ly la aprueba → se borra.
2. Reglas únicas: `regla_impacto_proveedor.accion_cta_cte/stock/costo` como única fuente (requeridos + CHECK); quitar las otras 4.
3. Aprobar único: una sola función que aplica cta cte + stock (marca por ítem) + costo según regla; todos los botones la usan; se quitan los otros 4 caminos.
4. Saldo: tabla de saldo inicial por proveedor + fecha cargada de la planilla; saldo = inicial + movimientos posteriores; saldo_deuda se recalcula de ahí; control de cuadre por proveedor.
5. Sin coincidencia: alias guardado al vincular, crear producto o descartar; un solo estado "coincide"; sugerido en pantalla.
6. Grilla Comprobantes, tabla Proveedor, 3.3 Ingresos y vista Productos exactamente con las columnas y fórmulas de arriba, editables.
7. Flujo de archivos ORIGINAL → OCR.CSV con confirmación, y Listas con comparación; mayor = actualizar al confirmar, menor = aviso (Sugerencia/Actualizar/Descartar) en Panel Revisión único.
Primer entregable: guardar esta especificación en `docs/ESPECIFICACION-PROCESOS-LY.md` (en el worktree) para que no se pierda.

## Diseño objetivo
- 1 tabla de reglas proveedor+tipo (regla_impacto_proveedor.accion_*), con requeridos y CHECK.
- 1 proceso de aprobar = SÍ/NO, siempre cadena completa (cta cte + stock + costo) o nada.
- 1 libro de cta cte: saldo inicial por proveedor y fecha + movimientos = saldo final; saldo_deuda derivado.
- 1 memoria de sin coincidencia: se resuelve una vez (vincular / crear / descartar) y se guarda para el próximo.
- Lista de borrado previa, aprobada por Ly antes de tocar nada.

## Verificación
tsc, lint, test (dos veces); consultas de solo lectura para cuadrar saldo inicial + movimientos = saldo_deuda por proveedor.

## Paso 1 — Lista de borrado (verificada en origin/main, 0 usos en app/lib/components)
Código:
- Ciclo nuevo: `app/api/admin/ciclo-nuevo/`, `lib/ciclo-comprobantes-nuevo.ts`
- Rutas sin llamador: `app/api/admin/validar-costos/`, `app/api/admin/comprobantes/procesar/` (solo un test), `app/api/admin/proveedores/[id]/estado/`
- Componentes sin uso: `components/admin/ComprobantesAdmin.tsx`, `components/admin/ConfirmarStock.tsx`, `components/admin/MapeoItems.tsx`,
  `app/panel/proveedores/historial-comprobantes.tsx`, `app/panel/gestor-precios/panel-gestor-precios.tsx`
- Archivos sin extensión (Next no los toma): `app/panel/stock-natural/page`, `app/api/dtup-stock/route`
Base (migración nueva, la corre Ly):
- Tablas: `comprobantes_compra_nuevo`, `items_compra_nuevo`, `proveedores_nuevo`, `archivos_procesados_nuevo`,
  `movimientos_cuenta_proveedor_nuevo`, `propuestas_mapeo`, `confirmaciones`, `tmp_ocr`
- Funciones: `cargar_comprobante_json_nuevo`, `registrar_compra`, `cargar_comprobante_compra`, `cargar_lote_comprobantes`,
  `obtener_saldo_proveedor`, `obtener_movimientos_proveedor`, `obtener_cambios_recientes_costos`, `obtener_historial_precios_producto`,
  `clasificar_documento`, `marcar_archivo_impactado`, `validar_todos_costos`, `validar_costos_producto`, `vincular_duplicados`,
  `recalcular_precio_venta` (+ `margen_sugerido`, `norm_text`), vistas `items_compra_pendientes_limpios`, `precios_venta`
NO se borra (sí se usa): `cargar-lista.tsx` (Cargar documentos y Drive), `/api/revision/aprobar` (se reemplaza en el paso 3).

## Paso 2 — Reglas únicas (brief para la próxima sesión)
Fuente única: `regla_impacto_proveedor` (proveedor+tipo) con accion_cta_cte / accion_stock / accion_costo NOT NULL + CHECK.
Dejar sin uso (no borrar): proveedores.documento_cta_cte/afecta_stock, regla.afecta_*, tipos_comprobante.movimiento, lib/tipos-comprobante.ts movimientoDeTipo.
Migración nueva: completar reglas faltantes con la lógica actual, trigger calc_imputa_cta_cte, signo_cta_cte_comprobante y corregir_impacto_comprobante leen solo la regla.
TS tolera migración no aplicada (42703/PGRST204). tsc + npm test x2 (1 falla ya existe en main). Tipo X: preguntar a Ly.

### Paso 2 — Hecho (27/11)
- Migración: `supabase/migrations/20261128_reglas_unicas.sql` (la corre Ly). Completa 15 reglas vacías y crea 9 (TRANSFERENCIA) con la lógica vieja; NOT NULL + CHECK.
- Base: trigger, signo, corregir_impacto y fijar_accion (solo firma de 7) leen solo la regla. Sin regla = sin efecto.
- Web: Ingresos toma Suma/Resta de `accion_stock`; POST comprobantes toma el signo de la regla; se quitaron del editor de proveedor "Documento que impacta cuenta corriente" y "Afecta stock".
- Falta decisión de Ly: tipos "X" y "COMPROBANTE X" (3 comprobantes, proveedores 12 y 25) no existen en `tipos_comprobante` → quedan sin regla.

### Paso 3 — Hecho (27/11): Aprobar único
- Migración: `supabase/migrations/20261129_aprobar_unico.sql` (la corre Ly). Crea `aprobar_comprobante(p_id, p_aprobar, p_nota, p_sin_costo)`.
  - SÍ: APROBADO + cuenta corriente (`aplicar_cta_cte` solo de ese comprobante, signo de la regla) + stock por ítem con marca
    `comprobante:<id>:item:<id>` (suma = `ingresar_mercaderia`, resta = SALIDA; respeta la marca vieja COMPRA) + costo (X del renglón,
    solo si sube o no había; las bajas vuelven en `bajas` para Actualizar/Descartar en el panel). Todo según `regla_impacto_proveedor.accion_*`,
    en una transacción (si un paso falla no queda nada). Sin regla = aprueba sin efectos. Valida número, total (si hay cta) e ítems sin vincular.
  - NO: queda REVISAR, sin efectos.
- Web: un solo camino `POST /api/admin/comprobantes/[id]/aprobar` (Revisión, Detalle/Unificado, Recibidos, grillas de Drive, Comprobantes
  recibidos y Compras, Editar comprobante). Cargar comprobante (`procesar-comprobante`) llama a la misma función (los renglones "Descartar" van en `p_sin_costo`).
- Quitados: `/api/admin/comprobantes/[id]/confirmar` y `/api/revision/aprobar` (apartados en `app/panel/laboratorio/_guardados`), `resolver_comprobante`
  desde la web, el selector de estado de las grillas y Editar comprobante → `corregir_impacto_comprobante` (el PUT ya no acepta `estado` ni `imputa_*`).
  En la base quedan sin uso `resolver_comprobante` y `corregir_impacto_comprobante` (no se borran).
- Efectos en pantalla: las casillas Cuenta/Stock/Costo quedan solo para ver (las fija la regla). En las grillas de Compras y Comprobantes recibidos
  Stock/Cuenta muestran el sentido de la regla; en la grilla de Drive cambiar el efecto guarda solo la regla (no revierte efectos ya aplicados).
- Sin migración aplicada: Aprobar responde 409 con la ruta; Cargar comprobante deja CARGADO sin efectos.
- Fuera de este paso: `POST /api/admin/comprobantes` (sin llamador) sigue aplicando stock y cuenta por su cuenta.
