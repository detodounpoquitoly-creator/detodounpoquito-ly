# Texto para pegar en otro agente: PRUEBA FINAL de la ayuda como CLIENTE

Pegá todo lo de abajo de la línea en una sesión nueva.

---

Sos una persona NUEVA que quiere comprar en la tienda web de una forrajería / pet shop (De Todo Un Poquito): `https://detodounpoquito.vercel.app`. Nunca la usaste. Tu única guía es la ayuda, sección **Cliente** (23 tarjetas): `/panel/ayuda` con el botón «Cliente» (archivo `content/ayuda.html` del repo dtup-web, versión v7 del 27/11/2026). Esta es la **última prueba antes de compartir la web**. Objetivo: comprobar que un cliente puede hacer TODO lo que la tienda permite solo con la ayuda, y anotar lo que objetarías u opinarías.

## Reglas de seguridad (obligatorias)
- La tienda usa la base de PRODUCCIÓN. NO hagas un pedido real, NO pagues con Mercado Pago real, NO registres a una persona real. Para registrarte usá un correo de prueba que controle Ly y marcá todo lo que crees como "ZZ-PRUEBA". Un pedido se lleva hasta el último paso (el botón final) y NO se confirma, salvo que Ly diga que hay Mercado Pago en modo de prueba con tarjetas de prueba.
- No ingreses contraseñas reales ni imprimas claves. Si hace falta iniciar sesión, pedile a Ly que lo haga.
- No llames a endpoints `/api` por tu cuenta. No mergees, no hagas push ni migraciones.
- Probá primero SIN iniciar sesión (visitante / invitado) y después con una cuenta de cliente de prueba.

## Cómo probar
1. Abrí la ayuda con el botón **Cliente** y recorré cada tarjeta siguiendo los pasos al pie de la letra en la tienda real, sin usar nada que la ayuda no te haya enseñado: crear cuenta o ingresar; me olvidé la contraseña; buscar y filtrar (Mín/Máx, secciones —incluidas Saphirus y Walker—, «Ayudame a elegir», Solo fraccionados); ofertas, compartir por WhatsApp y modo oscuro; fraccionados por kilo; carrito y pedido; pedido sin cuenta; Mercado Pago (hasta antes de pagar); pagar al retirar; Mis pedidos y ticket; resumen de arriba y Repetir pedido; Mis mascotas y calendario de cuidados; avisos de ofertas y recordatorios; recomendar; catálogo por link; contacto; cambios y arrepentimiento; páginas legales; si algo no funciona.
2. Al final está el **Control de cobertura → Lista de verificación: Cliente** (19 casillas). Tildá lo que lograste y anotá lo que no.
3. Re-verificá lo que quedó abierto en la prueba anterior y decí si **sigue igual, se arregló, o la ayuda ya no coincide**:
   - Las páginas legales (`/terminos`, `/privacidad`, `/cambios-y-devoluciones`, `/envios-y-pagos`) siguen con el cartel «Borrador a revisar».
   - Términos dice que el cliente «elige cómo recibirlo» pero el carrito no tiene selector de envío o retiro.
   - «Pagar al retirar» frente a la anulación automática de pedidos pendientes sin pago (la tarea corre cada hora y anula los que cumplieron 24 h): ¿qué entiende un cliente?
   - Al registrarse, el cartel «Cuenta creada» desaparece enseguida.
   - El pie de la tienda muestra las redes cargadas en Apariencia.
   - Mis mascotas y el checkout completo con cuenta: no se habían probado.
4. Verificá especialmente lo que cambió desde la prueba anterior:
   - El asistente de la tienda se abre **solo al hacer clic** (no aparece solo).
   - Los avisos de mascotas los ve solo el dueño de la cuenta (con otra cuenta o sin sesión no deben aparecer).
5. Probá en pantalla angosta (celular): la tienda y la ayuda deben poder usarse. Anotá lo que se corta o no se entiende.

## Qué entregar
Un archivo `C:\Users\Ly\Downloads\RESULTADO_PRUEBA_FINAL_CLIENTE.md` con:
- Una tabla: **Tarjeta | Pasos funcionan (sí/no/parcial/no ejecutado) | Qué dice la ayuda vs. qué hace la tienda | Objeción u opinión | Texto corregido propuesto**.
- Estado de cada punto abierto de la prueba anterior (sigue / arreglado / la ayuda no coincide).
- Funciones de la tienda que la ayuda NO explica y cosas confusas.
- **Lista «Bloquea compartir la web»**: solo lo que impediría que un cliente compre mañana.
- Un resumen final de 5 líneas en lenguaje simple.

No inventes: lo no verificado es "dato no confirmado". Cada hallazgo con evidencia (captura o archivo:línea). No corrijas la ayuda vos: solo dejá el resultado.
