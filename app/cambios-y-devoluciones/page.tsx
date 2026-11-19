import type { Metadata } from "next";
import PaginaLegal from "@/components/legal/pagina-legal";
import BotonArrepentimiento from "@/components/legal/boton-arrepentimiento";
import { NEGOCIO, direccionCompleta, waLink } from "@/lib/negocio";

export const metadata: Metadata = { title: "Cambios y devoluciones · De Todo Un Poquito", description: "Derecho de arrepentimiento, cambios y devoluciones (Ley 24.240)." };

export default function Cambios() {
  return (
    <PaginaLegal titulo="Cambios y devoluciones" actualizado="noviembre de 2026 (borrador)">
      <h2 className="!mt-0">Derecho de arrepentimiento</h2>
      <p>Si compraste por la tienda online (a distancia), tenés <strong>10 días corridos</strong> para arrepentirte, contados desde que recibís el producto o desde que se celebra el contrato, lo que ocurra último (art. 34 de la Ley 24.240 de Defensa del Consumidor). No hace falta dar explicaciones y no tiene costo para vos.</p>
      <ul>
        <li>Avisanos dentro de ese plazo con el botón de abajo o por los canales de contacto.</li>
        <li>Te devolvemos el importe pagado. Los gastos de devolución del producto corren por cuenta del negocio, según la ley.</li>
        <li>El producto tiene que volver sin uso y en su envase original.</li>
      </ul>
      <BotonArrepentimiento />
      <p>También podés llevar el producto al local ({direccionCompleta}; {NEGOCIO.horarioTexto.toLowerCase()}) o llamarnos al {NEGOCIO.telefono}. Correo electrónico para el arrepentimiento: <strong>a completar por el negocio</strong>; mientras tanto, usá WhatsApp o el teléfono.</p>

      <h2>Cambios</h2>
      <p>Para cambiar un producto, contanos qué compraste y qué necesitás. Las condiciones y plazos de cambio los coordinamos caso por caso: <a href={waLink("Hola! Quiero consultar por un cambio de un producto.")} target="_blank" rel="noopener noreferrer">consultanos por WhatsApp</a>. Por la naturaleza del producto (alimento, productos fraccionados o abiertos), conviene avisarnos cuanto antes.</p>

      <h2>Producto con falla o distinto al pedido</h2>
      <p>Si recibís un producto defectuoso, vencido o distinto al que pediste, tenés derecho a que se repare, se cambie o se te devuelva el dinero (Ley 24.240, arts. 10 bis y 17 a 19). Escribinos con tu número de pedido y una foto, y lo resolvemos.</p>

      <h2>Cómo se devuelve el dinero</h2>
      <p>La devolución se hace por el mismo medio de pago que usaste, o por otro que acordemos con vos. El plazo depende del medio (por ejemplo, Mercado Pago o transferencia). Para más detalle, consultanos por WhatsApp.</p>

      <h2>Pedidos pendientes y anulaciones</h2>
      <p>Un pedido sin pagar se anula solo a las 24 horas. Si querés anularlo antes, avisanos.</p>
    </PaginaLegal>
  );
}
