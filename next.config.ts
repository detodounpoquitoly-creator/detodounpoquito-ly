import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // No anunciar el framework en cada respuesta.
  poweredByHeader: false,
  // web-push usa módulos nativos de Node (crypto, https); se carga tal cual en el servidor.
  serverExternalPackages: ["web-push"],
};

export default nextConfig;
