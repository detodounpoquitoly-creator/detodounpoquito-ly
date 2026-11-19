import type { Metadata } from "next";
import PaginaLegal from "@/components/legal/pagina-legal";
import { NEGOCIO, direccionCompleta, waLink } from "@/lib/negocio";

export const metadata: Metadata = { title: "Política de privacidad · De Todo Un Poquito", description: "Cómo cuidamos tus datos personales (Ley 25.326)." };

export default function Privacidad() {
  return (
    <PaginaLegal titulo="Política de privacidad" actualizado="noviembre de 2026 (borrador)">
      <p>En <strong>{NEGOCIO.nombreComercial}</strong> cuidamos tus datos. Esta política explica qué datos pedimos, para qué los usamos y qué derechos tenés, según la Ley 25.326 de Protección de los Datos Personales.</p>

      <h2>1. Responsable</h2>
      <ul>
        <li>{NEGOCIO.razonSocial} (nombre comercial: {NEGOCIO.nombreComercial}) · CUIT {NEGOCIO.cuit}</li>
        <li>{direccionCompleta}</li>
        <li>Teléfono {NEGOCIO.telefono} · WhatsApp {NEGOCIO.whatsappVisible}</li>
      </ul>

      <h2>2. Qué datos recopilamos</h2>
      <ul>
        <li><strong>De tu cuenta:</strong> nombre, correo electrónico y teléfono.</li>
        <li><strong>De tus pedidos:</strong> productos, importes, medio de pago elegido y dirección o aclaraciones de entrega.</li>
        <li><strong>De tus mascotas</strong> (si las cargás): nombre, especie y datos que ingreses para recomendarte productos y recordatorios.</li>
        <li><strong>Técnicos:</strong> datos básicos de uso y cookies necesarias para mantener tu sesión y el carrito.</li>
      </ul>
      <p>No guardamos los datos de tu tarjeta: el pago online lo procesa Mercado Pago.</p>

      <h2>3. Para qué los usamos</h2>
      <ul>
        <li>Gestionar tus pedidos, entregas y pagos.</li>
        <li>Contactarte por tu compra.</li>
        <li>Mostrarte tu historial y recomendaciones para tus mascotas.</li>
        <li>Cumplir obligaciones legales y contables.</li>
      </ul>
      <p>No vendemos tus datos. Solo te enviamos avisos de ofertas si los activás, y podés desactivarlos cuando quieras.</p>

      <h2>4. Con quién los compartimos</h2>
      <ul>
        <li><strong>Mercado Pago</strong>, para procesar pagos online.</li>
        <li><strong>Proveedores de infraestructura</strong> (alojamiento y base de datos), que guardan la información por cuenta nuestra.</li>
        <li>Autoridades, cuando una ley o una orden judicial lo exijan.</li>
      </ul>

      <h2>5. Tus derechos</h2>
      <p>Podés acceder a tus datos, rectificarlos, actualizarlos o pedir que los eliminemos (supresión), de forma gratuita en los plazos de ley, escribiéndonos por <a href={waLink("Hola! Quiero ejercer mis derechos sobre mis datos personales (acceso, rectificación o supresión).")} target="_blank" rel="noopener noreferrer">WhatsApp</a>. Para pedidos ya realizados podemos conservar lo necesario por obligaciones legales y contables.</p>
      <p>La Agencia de Acceso a la Información Pública (AAIP), como órgano de control de la Ley 25.326, atiende denuncias y reclamos por incumplimientos de esta ley.</p>

      <h2>6. Seguridad y conservación</h2>
      <p>Aplicamos medidas técnicas y organizativas razonables para proteger tus datos. Los conservamos mientras tengas una cuenta o sea necesario para cumplir obligaciones legales. Domicilio del responsable: {direccionCompleta}.</p>

      <h2>7. Cookies</h2>
      <p>Usamos cookies necesarias para iniciar sesión y recordar tu carrito. Podés borrarlas desde tu navegador, aunque algunas funciones dejarían de andar.</p>

      <h2>8. Cambios</h2>
      <p>Si cambiamos esta política, publicaremos la nueva versión en esta página.</p>
    </PaginaLegal>
  );
}
