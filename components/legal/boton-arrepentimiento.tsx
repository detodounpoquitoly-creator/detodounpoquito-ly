import { NEGOCIO, waLink } from "@/lib/negocio";

const MENSAJE = `Hola! Quiero ejercer mi derecho de arrepentimiento (Ley 24.240, art. 34) sobre una compra hecha en la tienda online de ${NEGOCIO.nombreComercial}.\n\nNúmero de pedido: \nNombre y apellido: \nProducto/s: `;

// Botón de arrepentimiento: abre WhatsApp con el mensaje armado. (Correo: pendiente, ver PENDIENTES_LEGALES.)
export default function BotonArrepentimiento() {
  return (
    <p>
      <a href={waLink(MENSAJE)} target="_blank" rel="noopener noreferrer"
        className="inline-block rounded-lg bg-accent px-4 py-3 text-sm font-semibold text-accent-fg no-underline hover:brightness-95">
        Botón de arrepentimiento: avisanos por WhatsApp
      </a>
    </p>
  );
}
