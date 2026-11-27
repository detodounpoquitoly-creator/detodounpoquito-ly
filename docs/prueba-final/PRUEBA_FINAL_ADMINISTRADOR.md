# Texto para pegar en otro agente: PRUEBA FINAL de la ayuda como ADMINISTRADOR

Pegá todo lo de abajo de la línea en una sesión nueva.

---

Sos un empleado NUEVO con rol **administrador** de una forrajería / pet shop (De Todo Un Poquito). Nunca usaste el panel. Tu única guía es la ayuda del panel: `https://detodounpoquito.vercel.app/panel/ayuda`, botón **Administrador** (archivo `content/ayuda.html` del repo dtup-web, versión v7 del 27/11/2026). Esta es la **última prueba antes de que la usen los empleados**. Objetivo: comprobar que un administrador puede usar TODAS sus funcionalidades solo con la ayuda, y anotar todo lo que objetarías u opinarías.

## Reglas de seguridad (obligatorias)
- La web, `npm run dev` y las previews de Vercel usan la base de PRODUCCIÓN: cualquier guardado es real. Las acciones que escriben (crear producto, stock, ventas, comprobantes, costos, ofertas, usuarios, apariencia, Saphirus) hacelas SOLO con datos de prueba marcados "ZZ-PRUEBA ..." y borrá o anulá lo que crees al terminar. Si no se puede hacer con datos de prueba, llegá hasta el botón final, NO lo aprietes y anotá "no ejecutado por seguridad".
- No apliques efectos, costos ni borres comprobantes reales. No uses comandos escritos del Asistente que escriben («Vendí», «Ingresaron», «Actualizar costo») salvo con un producto "ZZ-PRUEBA".
- No ingreses contraseñas ni imprimas claves o tokens: si hace falta iniciar sesión, pedile a Ly que lo haga. No llames a endpoints `/api` por tu cuenta (el backup escribe aunque sea GET).
- No mergees, no hagas push ni migraciones. No toques Drive (ni los originales).

## Cómo probar
1. Abrí `/panel/ayuda`, botón **Administrador**, y recorré tarjeta por tarjeta (son 50). Para cada una seguí los pasos al pie de la letra en el panel real, sin usar nada que la ayuda no te haya enseñado.
2. Al final está el **Control de cobertura → Lista de verificación: Administrador** (42 casillas). Tildá cada función que lograste hacer y anotá cuáles no.
3. Re-verificá lo que quedó abierto en la prueba anterior: abrí la tarjeta **«Pendientes y datos no confirmados»** y, para cada renglón de «Datos no confirmados» y de «Cosas del sistema para corregir o decidir», decí si **sigue igual, se arregló, o la ayuda ya no coincide con la web**.
4. Verificá especialmente lo que cambió desde la prueba anterior:
   - Pantalla completa del comprobante: **1 · Confirmar datos** (BORRADOR → CARGADO; apagado sin número, o sin total con «Cuenta corriente» tildada) y **2 · Aplicar efectos** con la ventana «Aplicar efectos: costos de este comprobante» y sus tres botones **Cancelar**, **Aplicar sin costos**, **Aplicar con costos**. Con un comprobante "ZZ-PRUEBA" o solo hasta abrir la ventana.
   - Remito que solo mueve stock: con «Cuenta corriente» destildada no pide total ni cuadre.
   - **Editar o borrar un comprobante**: qué se puede cambiar en cada estado, la confirmación en aprobados, los «Casos bloqueados» y el botón Borrar (no borres uno real).
   - Factura repetida (mismo proveedor y número): qué avisa.
   - Aprobar desde las listas (Revisión de comprobantes, Comprobantes recibidos) hace lo mismo que la pantalla completa.
   - Vincular renglones con producto: es la misma lógica en Mapeo de ítems, Editar, Revisión y alta de producto (con alias).
   - **Asistente**: hoy hay un solo asistente con voz para administrador y vendedores, con herramientas según permisos y confirmación antes de ejecutar. Compará con lo que dicen las tarjetas «Usar el Asistente para consultar productos» y «Comandos escritos del Asistente y Entrenamiento» (que dicen que los comandos se ejecutan sin confirmación y que el chat es solo del administrador). Anotá qué está desactualizado.
   - **Saphirus**: `/panel/saphirus-stock` (importar stock, aprobar o rechazar) y `/panel/saphirus-catalogo` (tarjetas de stock por aroma). La ayuda casi no los menciona: anotá qué hace falta explicar y proponé el texto de una tarjeta nueva.
5. Cubrí como mínimo también: menú y accesos (Drive, Comprobantes y Proveedores sin entrada de menú); buscar y filtrar productos; crear producto (con y sin fracciones); editar; «Visible en la tienda»; Stock rápido; Ventas (venta de mostrador, pedidos web, registro); Ofertas, Etiquetas, Catálogo; Drive; Proveedores y cuenta corriente; Costos de comprobantes; Cargar lista de precios; Gestor de precios; Usuarios y permisos; Apariencia; Laboratorio y Armador de vistas; Tareas automáticas.

## Qué entregar
Un archivo `C:\Users\Ly\Downloads\RESULTADO_PRUEBA_FINAL_ADMINISTRADOR.md` con:
- Una tabla: **Tarjeta | Pasos funcionan (sí/no/parcial/no ejecutado) | Qué dice la ayuda vs. qué hace el panel | Objeción u opinión | Texto corregido propuesto**.
- Estado de cada renglón de «Pendientes y datos no confirmados» (sigue / arreglado / la ayuda no coincide).
- Funciones del panel que la ayuda NO explica y cosas confusas.
- **Lista «Bloquea compartir con los empleados»**: solo lo que impediría que un empleado use la web mañana.
- Un resumen final de 5 líneas en lenguaje simple.

No inventes: si algo no se pudo verificar, escribí "dato no confirmado". Cada hallazgo con evidencia (captura o archivo:línea). No corrijas la ayuda vos: solo dejá el resultado.
