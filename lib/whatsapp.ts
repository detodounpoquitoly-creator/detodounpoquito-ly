import { NEGOCIO } from "@/lib/negocio";

// El número vive en lib/negocio.ts (única fuente). Se re-exporta para no romper los imports existentes.
export const WA_NUMERO: string = NEGOCIO.whatsapp;
export const SITIO = process.env.NEXT_PUBLIC_SITIO || "https://detodounpoquito.vercel.app";

export const waContacto = (texto = "Hola! Quería hacer una consulta en De Todo Un Poquito.") =>
  `https://wa.me/${WA_NUMERO}?text=${encodeURIComponent(texto)}`;

// Abre WhatsApp para elegir a quién enviar el mensaje de invitación con el link de la tienda.
export const MENSAJE_INVITACION = `¡Hola! 🐾 Te invito a conocer la tienda online de *De Todo Un Poquito*: mirá productos y ofertas, y hacé tu pedido desde acá 👉 ${SITIO}`;
export const waInvitar = () => `https://wa.me/?text=${encodeURIComponent(MENSAJE_INVITACION)}`;
