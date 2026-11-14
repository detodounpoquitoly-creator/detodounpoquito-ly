// WhatsApp del negocio (formato internacional Argentina móvil: 54 9 + área + número)
export const WA_NUMERO = "5493415040620";
export const SITIO = process.env.NEXT_PUBLIC_SITIO || "https://detodounpoquito.vercel.app";

export const waContacto = (texto = "Hola! Quería hacer una consulta en De Todo Un Poquito.") =>
  `https://wa.me/${WA_NUMERO}?text=${encodeURIComponent(texto)}`;

// Abre WhatsApp para elegir a quién enviar el mensaje de invitación con el link de la tienda.
export const MENSAJE_INVITACION = `¡Hola! 🐾 Te invito a conocer la tienda online de *De Todo Un Poquito*: mirá productos y ofertas, y hacé tu pedido desde acá 👉 ${SITIO}`;
export const waInvitar = () => `https://wa.me/?text=${encodeURIComponent(MENSAJE_INVITACION)}`;
