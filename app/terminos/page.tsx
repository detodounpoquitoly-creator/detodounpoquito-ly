import type { Metadata } from "next";
import PaginaLegal from "@/components/legal/pagina-legal";
import { NEGOCIO, direccionCompleta, waLink } from "@/lib/negocio";

export const metadata: Metadata = { title: "Términos y condiciones · De Todo Un Poquito", description: "Condiciones de uso de la tienda online de De TODO \"un poquito\" Forraje." };

export default function Terminos() {
  return (
    <PaginaLegal titulo="Términos y condiciones" actualizado="noviembre de 2026 (borrador)">
      <p>Estos términos regulan el uso de la tienda online de <strong>{NEGOCIO.nombreComercial}</strong>, {NEGOCIO.rubro.toLowerCase()} de {NEGOCIO.ciudad}. Al usar la tienda o hacer un pedido, aceptás estas condiciones.</p>

      <h2>1. Quiénes somos</h2>
      <ul>
        <li>Nombre comercial: {NEGOCIO.nombreComercial}</li>
        <li>Razón social: {NEGOCIO.razonSocial}</li>
        <li>CUIT: {NEGOCIO.cuit}</li>
        <li>Domicilio del local: {direccionCompleta}</li>
        <li>Teléfono: {NEGOCIO.telefono} · WhatsApp: {NEGOCIO.whatsappVisible}</li>
        <li>Horario: {NEGOCIO.horarioTexto}</li>
      </ul>

      <h2>2. Qué vendemos</h2>
      <p>{NEGOCIO.ventas}: alimento, accesorios y juguetes para mascotas. También atendemos a proteccionistas. Las fotos y descripciones son orientativas; puede haber pequeñas diferencias de presentación o marca.</p>

      <h2>3. Precios y stock</h2>
      <p>Los precios están en pesos argentinos. Pueden cambiar sin aviso previo, pero el precio que ves al confirmar el pedido es el que se aplica a ese pedido. Si un producto se agotó entre tu pedido y la preparación, te avisamos para ofrecerte una alternativa o devolverte lo pagado.</p>

      <h2>4. Cómo comprar</h2>
      <ul>
        <li>Armás el carrito, elegís cómo recibirlo (envío a domicilio o retiro en tienda) y el medio de pago.</li>
        <li>El pedido queda registrado como <em>pendiente</em> hasta que se acredita el pago. Un pedido pendiente que no se paga en 24 horas se anula solo.</li>
        <li>También podés comprar directamente en el local.</li>
      </ul>

      <h2>5. Pagos, envíos y cambios</h2>
      <p>Los medios de pago, las condiciones de entrega y las políticas de cambios y devoluciones están en sus propias páginas: <a href="/envios-y-pagos">Envíos y pagos</a> y <a href="/cambios-y-devoluciones">Cambios y devoluciones</a>. Forman parte de estos términos.</p>

      <h2>6. Tu cuenta</h2>
      <p>Para hacer pedidos o guardar tus mascotas creás una cuenta. Sos responsable de la veracidad de tus datos y de cuidar tu contraseña. Podemos suspender cuentas que se usen de forma fraudulenta.</p>

      <h2>7. Derechos del consumidor</h2>
      <p>Estos términos no limitan los derechos que te da la Ley 24.240 de Defensa del Consumidor, incluido el derecho de arrepentimiento en compras a distancia (ver <a href="/cambios-y-devoluciones">Cambios y devoluciones</a>). Si hay algún conflicto entre estos términos y la ley, prevalece la ley.</p>

      <h2>8. Propiedad intelectual</h2>
      <p>El nombre, logo, textos e imágenes de la tienda pertenecen al negocio o se usan con permiso. No podés copiarlos con fines comerciales sin autorización.</p>

      <h2>9. Cambios en estos términos</h2>
      <p>Podemos actualizar este texto. La versión vigente es la publicada en esta página.</p>

      <h2>10. Contacto y reclamos</h2>
      <p>Para cualquier consulta o reclamo escribinos por <a href={waLink("Hola! Tengo una consulta sobre la tienda online.")} target="_blank" rel="noopener noreferrer">WhatsApp</a> o llamanos al {NEGOCIO.telefono}. Como consumidor, ante cualquier controversia podés acudir a los tribunales competentes que establece la ley. Datos de la autoridad de defensa del consumidor y jurisdicción aplicable: <strong>a completar por el negocio</strong>.</p>
    </PaginaLegal>
  );
}
