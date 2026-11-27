// Datos reales del negocio. Única fuente: pie de página, páginas legales, ticket y WhatsApp.
// Lo que no se conoce NO está acá: ver PENDIENTES_LEGALES al final.

export const NEGOCIO = {
  nombreComercial: 'Forraje DE TODO "un poquito"',
  // Sin «Forraje»: se usa en el copyright del pie.
  nombreCorto: 'DE TODO "un poquito"',
  rubro: "Tienda de Mascotas",
  ciudad: "Villa Gobernador Gálvez",
  ubicacionPie: "Villa Gobernador Gálvez · Rosario · Santa Fe · Argentina",
  direccion: "Av. San Martín 2566",
  razonSocial: "PINO LEE ANN",
  cuit: "23-93712391-4",
  // Teléfono fijo (para mostrar) y WhatsApp (internacional Argentina móvil: 54 9 + área + número).
  telefono: "0341-3171337",
  telefonoLink: "+543413171337",
  whatsapp: "5493415040620",
  whatsappVisible: "+54 9 341 504-0620",
  facebook: "https://www.facebook.com/detodounpoquitoforraje/",
  instagram: "https://www.instagram.com/forrajedetodounpoquito/",
  horario: [
    { dias: "Lunes a sábados", franjas: "8:30 a 12:30 y 16:00 a 20:00" },
  ],
  horarioTexto: "Lunes a sábados de 8:30 a 12:30 y de 16:00 a 20:00",
  ventas: "Venta por mayor y menor",
  productos: "Alimento, accesorios y juguetes para mascotas; atención a proteccionistas",
  entregas: ["Envíos a domicilio", "Retiro en tienda", "Compras en el local"],
  pagos: ["Efectivo", "Transferencias", "Tarjetas de débito y crédito", "QR", "Pagos móviles NFC", "Mercado Pago (online)"],
} as const;

export const direccionCompleta = `${NEGOCIO.direccion}, ${NEGOCIO.ciudad}`;

export const waLink = (texto: string) => `https://wa.me/${NEGOCIO.whatsapp}?text=${encodeURIComponent(texto)}`;

export const PAGINAS_LEGALES = [
  { href: "/terminos", titulo: "Términos y condiciones" },
  { href: "/privacidad", titulo: "Política de privacidad" },
  { href: "/cambios-y-devoluciones", titulo: "Cambios y devoluciones" },
  { href: "/envios-y-pagos", titulo: "Envíos y pagos" },
] as const;

// Datos que el negocio todavía no pasó. Las páginas legales los resuelven con texto genérico
// ("consultá por WhatsApp"). Completarlos acá y en el texto de cada página.
export const PENDIENTES_LEGALES = [
  "Correo electrónico de contacto y para el botón de arrepentimiento",
  "Plazos de entrega y de preparación del pedido (hoy: se consultan por WhatsApp)",
  "Datos de inscripción de la base de datos ante la AAIP (Ley 25.326), si corresponde",
  "Revisión final de todos los textos legales por un profesional",
] as const;
