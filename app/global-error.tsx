"use client";

// Último recurso: falla el layout raíz, así que no hay estilos ni tema; todo va inline.
export default function ErrorGlobal({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="es">
      <body style={{ fontFamily: "system-ui, sans-serif", display: "grid", minHeight: "100vh", placeItems: "center", margin: 0, padding: 16, textAlign: "center" }}>
        <div style={{ maxWidth: 360 }}>
          <h1 style={{ fontSize: 22 }}>Algo salió mal</h1>
          <p style={{ color: "#666", fontSize: 14 }}>Tuvimos un problema al cargar la tienda. Probá de nuevo en un momento.</p>
          <button onClick={() => reset()} style={{ padding: "10px 16px", borderRadius: 8, border: 0, background: "#111", color: "#fff", fontWeight: 600, marginRight: 8 }}>Reintentar</button>
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a href="/" style={{ fontSize: 14, color: "#444" }}>Volver al inicio</a>
        </div>
      </body>
    </html>
  );
}
