import type { Metadata, Viewport } from "next";

// Manifest propio: el tablero se instala aparte de la tienda (start_url /tablero).
export const metadata: Metadata = {
  title: "Tablero | De Todo Un Poquito",
  description: "Accesos internos del equipo",
  manifest: "/tablero.webmanifest",
  appleWebApp: { capable: true, statusBarStyle: "default", title: "DTup" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#fafafa" },
    { media: "(prefers-color-scheme: dark)", color: "#0a0a0b" },
  ],
};

export default function TableroLayout({ children }: { children: React.ReactNode }) {
  return <div className="min-h-dvh bg-bg">{children}</div>;
}
