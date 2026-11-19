import type { MetadataRoute } from "next";
import { SITIO } from "@/lib/whatsapp";

// La tienda es pública; el panel, la API y las pantallas privadas no se indexan.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/panel", "/api", "/admin", "/login", "/auth", "/pedidos", "/mascotas", "/ticket"] }],
    sitemap: `${SITIO}/sitemap.xml`,
  };
}
