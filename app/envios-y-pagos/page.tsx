import type { Metadata } from "next";
import PaginaLegal from "@/components/legal/pagina-legal";
import { NEGOCIO, direccionCompleta, waLink } from "@/lib/negocio";

export const metadata: Metadata = { title: "Envíos y pagos · De Todo Un Poquito", description: "Formas de entrega y medios de pago de De TODO \"un poquito\" Forraje." };

export default function EnviosYPagos() {
  return (
    <PaginaLegal titulo="Envíos y pagos" actualizado="noviembre de 2026 (borrador)">
      <h2 className="!mt-0">Cómo recibir tu compra</h2>
      <ul>
        {NEGOCIO.entregas.map((e) => <li key={e}>{e}</li>)}
      </ul>

      <h2>Envíos a domicilio</h2>
      <p>Zonas de envío, costo y plazos de entrega: consultalos por <a href={waLink("Hola! Quería consultar por el envío a domicilio (zona, costo y plazo).")} target="_blank" rel="noopener noreferrer">WhatsApp</a> o al {NEGOCIO.telefono} y te confirmamos según tu dirección. Si el pedido tiene costo de envío, lo ves en el total antes de pagar.</p>

      <h2>Retiro en tienda</h2>
      <p>Podés retirar tu pedido en {direccionCompleta}, en el horario de atención: {NEGOCIO.horarioTexto.toLowerCase()}.</p>

      <h2>Compras en el local</h2>
      <p>Atendemos {NEGOCIO.horarioTexto.toLowerCase()}. {NEGOCIO.ventas}.</p>

      <h2>Medios de pago</h2>
      <ul>
        {NEGOCIO.pagos.map((p) => <li key={p}>{p}</li>)}
      </ul>
      <p>En la tienda online podés pagar con <strong>Mercado Pago</strong>. Los demás medios se coordinan con el negocio o se usan en el local. No guardamos los datos de tu tarjeta.</p>

      <h2>Cuando pagás</h2>
      <ul>
        <li>El pedido queda pendiente hasta que se acredita el pago. Si no se paga en 24 horas, se anula solo.</li>
        <li>Cuando se acredita, el estado pasa a <em>Pagado</em> y empezamos a prepararlo.</li>
        <li>Tenés un comprobante no fiscal con el detalle, que podés ver desde <em>Mis pedidos</em>.</li>
      </ul>

      <h2>Dudas</h2>
      <p>Escribinos por <a href={waLink("Hola! Tengo una consulta sobre envíos y pagos.")} target="_blank" rel="noopener noreferrer">WhatsApp ({NEGOCIO.whatsappVisible})</a> o llamanos al {NEGOCIO.telefono}.</p>
    </PaginaLegal>
  );
}
