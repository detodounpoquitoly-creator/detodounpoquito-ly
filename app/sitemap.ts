import type { MetadataRoute } from "next";
import { SITIO } from "@/lib/whatsapp";

// Solo páginas públicas estáticas (no consulta la base).
export default function sitemap(): MetadataRoute.Sitemap {
  return [{ url: SITIO, changeFrequency: "daily", priority: 1 }];
}
