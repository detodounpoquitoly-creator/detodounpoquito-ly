import type { MetadataRoute } from "next";

// Permite instalar la tienda en la pantalla de inicio (necesario para avisos en iPhone).
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "De Todo Un Poquito",
    short_name: "De Todo",
    start_url: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#111111",
    icons: [{ src: "/logo.png", sizes: "any", type: "image/png" }],
  };
}
