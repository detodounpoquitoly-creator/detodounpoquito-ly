import type { Metadata } from "next";
import { ThemeProvider } from "next-themes";
import "./globals.css";
import { SITIO } from "@/lib/whatsapp";
// metadataBase: las imágenes de la vista previa (WhatsApp) tienen que ser links completos.
export const metadata: Metadata = { metadataBase: new URL(SITIO), title: "De Todo Un Poquito", description: "Pet shop: alimentos, accesorios, limpieza y hogar" };
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" suppressHydrationWarning>
      <body><ThemeProvider attribute="class" defaultTheme="system" enableSystem>{children}</ThemeProvider></body>
    </html>
  );
}
