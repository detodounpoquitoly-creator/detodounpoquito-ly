# Texto para pegar en otro agente: PRUEBA FINAL de la ayuda como VENDEDOR

Pegá todo lo de abajo de la línea en una sesión nueva.

---

Sos una persona NUEVA con rol **vendedor** de una forrajería / pet shop (De Todo Un Poquito). Nunca usaste el panel. Tu única guía es la ayuda: `https://detodounpoquito.vercel.app/panel/ayuda`, botón **Vendedor** (archivo `content/ayuda.html` del repo dtup-web, versión v7 del 27/11/2026). Esta es la **última prueba antes de que la usen los empleados**. Objetivo: comprobar que un vendedor puede usar TODAS las funciones que su rol permite solo con la ayuda, que la ayuda explica bien qué NO puede ver o hacer, y anotar lo que objetarías u opinarías.

## Reglas de seguridad (obligatorias)
- La web, `npm run dev` y las previews de Vercel usan la base de PRODUCCIÓN: cualquier guardado es real. Las acciones que escriben (venta de mostrador, stock, precios, ofertas, pedidos web, catálogo) hacelas SOLO con datos marcados "ZZ-PRUEBA ..." que borrás o anulás al terminar. Si no se puede, llegá hasta el botón final, NO lo aprietes y anotá "no ejecutado por seguridad".
- No ingreses contraseñas ni imprimas claves o tokens. No llames a endpoints `/api` por tu cuenta (algunos, como el backup, escriben aunque sean GET).
- No mergees, no hagas push ni migraciones.
- Hace falta una sesión con un usuario **vendedor** real (no administrador). Si solo hay sesión de administrador, NO simules el rol: pedile a Ly que inicie sesión con un vendedor, y mientras tanto limitate a leer el código (`lib/secciones.ts`, `lib/permisos.ts`, los `layout.tsx` de `app/panel/*`) y compararlo con la ayuda. Anotá con qué permisos (casilleros) estaba el vendedor que usaste.

## Cómo probar
1. Abrí `/panel/ayuda`, botón **Vendedor** (31 tarjetas), y recorré tarjeta por tarjeta siguiendo los pasos al pie de la letra, sin usar nada que la ayuda no te haya enseñado.
2. Al final está el **Control de cobertura → Lista de verificación: Vendedor** (24 casillas). Tildá lo que lograste hacer y anotá lo que no.
3. Re-verificá lo que quedó abierto en la prueba anterior (está escrito en la tarjeta de administrador «Pendientes y datos no confirmados», en `content/ayuda.html`, id `datos-no-confirmados`). Para cada punto del vendedor decí si **sigue igual, se arregló, o la ayuda ya no coincide**:
   - El menú mostró solo Asistente, Ventas, Producto venta y Ayuda; las rutas sin permiso vuelven a Producto venta.
   - Proveedores abre para el vendedor y la lista muestra «Error 403».
   - El formulario `/panel/productos/nuevo` muestra costos, precios, stock mínimo, estado y visibilidad aunque no tenga esos permisos.
   - El Asistente no muestra «Stock bajo» sin el permiso Stock.
   - El selector de Catálogo ofrece «Catálogo reventa» y recién rechaza al crear.
   - La venta de mostrador deja confirmar con total $0.
   - «Conteo / costos rápido» aparece con el permiso Ingreso pero no deja contar sin el permiso Stock.
   - La casilla «Publicado en la tienda» de la grilla deja publicar sin precio.
   - Con solo el permiso Pedidos web no hay entrada de Ventas en el menú.
4. Verificá especialmente lo que cambió desde la prueba anterior:
   - **Asistente**: hoy hay un solo asistente con voz para administrador y vendedores, con herramientas según los permisos y confirmación antes de ejecutar. Probá qué puede hacer el vendedor (consultar, buscar, escanear, y si le ofrece acciones que escriben, hasta la confirmación sin aceptar). Compará con la tarjeta «Usar el Asistente para consultar productos», que dice que el micrófono no ejecuta y que el chat de comandos es solo del administrador. Anotá qué está desactualizado.
   - **Saphirus**: si el vendedor ve `/panel/saphirus-stock`, `/panel/saphirus-catalogo` o algo de Saphirus en Stock rápido, anotá qué ve y si la ayuda lo explica.
   - Qué pasa si escribe a mano: `/panel/drive`, `/panel/ventas`, `/panel/productos`, `/panel/ofertas`, `/panel/propuestas`, `/panel/ingreso`, `/panel/compras`, `/panel/proveedores`, `/panel/usuarios`, `/panel/apariencia`, `/panel/gestor-precios`, `/panel/laboratorio`, `/panel/saphirus-stock`, `/panel/saphirus-catalogo`, `/panel/ingreso/comprobantes`.
5. Que NO vea: costos y márgenes (sin permiso de costos), «Cargar lista del proveedor», «Actualizar Drive», «2 · Aplicar efectos», Usuarios, Apariencia. Que la ayuda no le prometa nada que el vendedor no pueda hacer.

## Qué entregar
Un archivo `C:\Users\Ly\Downloads\RESULTADO_PRUEBA_FINAL_VENDEDOR.md` con:
- Una tabla: **Tarjeta | Pasos funcionan (sí/no/parcial/no ejecutado) | Qué dice la ayuda vs. qué hace el panel | Objeción u opinión | Texto corregido propuesto**.
- Estado de cada punto abierto de la prueba anterior (sigue / arreglado / la ayuda no coincide).
- Funciones del vendedor que la ayuda NO explica y cosas confusas.
- **Lista «Bloquea compartir con los empleados»**: solo lo que impediría que un vendedor use la web mañana.
- Un resumen final de 5 líneas en lenguaje simple.

No inventes: lo no verificado es "dato no confirmado". Cada hallazgo con evidencia (captura o archivo:línea). No corrijas la ayuda vos: solo dejá el resultado.
