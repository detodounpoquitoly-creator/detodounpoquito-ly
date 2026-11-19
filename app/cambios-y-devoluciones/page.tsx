import type { Metadata } from "next";
import PaginaLegal from "@/components/legal/pagina-legal";
import BotonArrepentimiento from "@/components/legal/boton-arrepentimiento";
import { NEGOCIO, direccionCompleta, waLink } from "@/lib/negocio";

export const metadata: Metadata = { title: "Cambios y devoluciones · De Todo Un Poquito", description: "Derecho de arrepentimiento, cambios y devoluciones (Ley 24.240)." };

export default function Cambios() {
  return (
    <PaginaLegal titulo="Cambios y devoluciones" actualizado="noviembre de 2026 (borrador)">
      <h2 className="!mt-0">Resumen</h2>
      <ul>
        <li><strong>Compras a distancia (tienda online):</strong> tenés derecho de arrepentimiento durante 10 días corridos, por ley.</li>
        <li><strong>Cambios:</strong> solo por falla de fábrica. No hacemos cambios por talle, color u otras preferencias.</li>
        <li>En todos los casos, el producto tiene que volver en el estado que se explica más abajo.</li>
      </ul>

      <h2>Derecho de arrepentimiento (10 días)</h2>
      <p>Si compraste por la tienda online (a distancia), podés arrepentirte dentro de los <strong>10 días corridos</strong> contados desde que recibís el producto o desde que se celebra el contrato, lo que ocurra último (art. 34 de la Ley 24.240 de Defensa del Consumidor). No hace falta dar explicaciones. Los gastos de devolución del producto corren por cuenta del negocio, según la ley.</p>
      <BotonArrepentimiento />
      <p>También podés avisarnos por teléfono al {NEGOCIO.telefono} o en el local ({direccionCompleta}; {NEGOCIO.horarioTexto.toLowerCase()}). Correo electrónico para el arrepentimiento: <strong>a completar por el negocio</strong>; mientras tanto, usá WhatsApp o el teléfono.</p>

      <h2>Estado en que debe estar el producto</h2>
      <p>Para el arrepentimiento y para cualquier devolución, el producto tiene que estar <strong>sin uso, en perfecto estado, con sus etiquetas, envase y embalaje originales</strong>, de modo que se pueda volver a vender.</p>
      <ul>
        <li>Si el producto fue usado (por ejemplo, una prenda que se le puso a la mascota), o está dañado o abierto por el cliente, <strong>no lo podemos aceptar</strong>, salvo que tenga una falla de fábrica.</li>
        <li>El producto debe devolverse en ese estado. Al recibirlo, el negocio revisa su estado antes de confirmar la devolución del dinero.</li>
      </ul>

      <h2>Cambios: solo por falla de fábrica</h2>
      <p>Cambiamos productos únicamente cuando tienen una <strong>falla de fábrica</strong>. No se cambia por talle, color, gusto de la mascota u otras razones personales. Si no estás seguro de qué elegir, <a href={waLink("Hola! Quiero consultar antes de comprar (talle, color u otra duda).")} target="_blank" rel="noopener noreferrer">consultanos por WhatsApp antes de comprar</a>.</p>
      <p>Si recibís un producto con falla de fábrica, vencido o distinto al que pediste, escribinos con tu número de pedido y una foto. Tenés derecho a que se repare, se cambie o se te devuelva el dinero (Ley 24.240, arts. 10 bis y 17 a 19).</p>

      <h2>Cómo se devuelve el dinero</h2>
      <p>La devolución se hace por el mismo medio de pago que usaste, o por otro que acordemos con vos, una vez revisado el producto. El plazo depende del medio (por ejemplo, Mercado Pago o transferencia). Para más detalle, <a href={waLink("Hola! Quiero consultar por una devolución.")} target="_blank" rel="noopener noreferrer">consultanos por WhatsApp</a>.</p>

      <h2>Pedidos pendientes y anulaciones</h2>
      <p>Un pedido sin pagar se anula solo a las 24 horas. Si querés anularlo antes, avisanos.</p>
    </PaginaLegal>
  );
}
