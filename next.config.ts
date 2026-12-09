import type { NextConfig } from "next";

// Cabeceras de seguridad para todas las rutas.
// Permissions-Policy: el panel usa cámara (escáner) y micrófono (dictado), solo desde el propio sitio;
// geolocalización y el resto de sensores no se usan y quedan apagados.
// Clickjacking: nadie puede embeber el sitio en un iframe ajeno (los iframes propios, como
// /panel/stock-natural.html, siguen andando con SAMEORIGIN).
// No hay Content-Security-Policy estricto a propósito: Next inyecta scripts inline y Mercado Pago,
// Supabase y el service worker de push se romperían sin una lista larga de orígenes. Se deja en
// modo "solo reportar" (no bloquea nada) con lo mínimo que sí es seguro: no embeber el sitio,
// no usar <base> ajeno ni mandar formularios a otros dominios.
const cabecerasSeguridad = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  {
    key: "Permissions-Policy",
    value: "camera=(self), microphone=(self), geolocation=(), payment=(self), usb=(), bluetooth=(), accelerometer=(), gyroscope=(), magnetometer=(), interest-cohort=()",
  },
  {
    key: "Content-Security-Policy-Report-Only",
    value: "frame-ancestors 'self'; base-uri 'self'; object-src 'none'",
  },
];

const nextConfig: NextConfig = {
  // No anunciar el framework en cada respuesta.
  poweredByHeader: false,
  // La ayuda (content/ayuda.html) se lee en tiempo de ejecución desde dos lugares:
  // la página /panel/ayuda (y su vista por rol) y el asistente. Sin esto, el Worker publicado
  // responde "no such file or directory, readAll '/bundle/content/ayuda.html'".
  outputFileTracingIncludes: {
    "/api/asistente": ["./content/ayuda.html"],
    "/api/asistente/**": ["./content/ayuda.html"],
    "/panel/ayuda": ["./content/ayuda.html"],
    "/panel/ayuda/**": ["./content/ayuda.html"],
  },
  // web-push usa módulos nativos de Node (crypto, https); se carga tal cual en el servidor.
  serverExternalPackages: ["web-push"],
  async headers() {
    return [{ source: "/:path*", headers: cabecerasSeguridad }];
  },
};

export default nextConfig;
