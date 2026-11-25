"use client";
import { useState } from "react";
import Link from "next/link";
import { supabaseBrowser } from "@/lib/supabase/client";
import ThemeToggle from "@/components/theme-toggle";

// Pide el mail y manda el link para elegir una clave nueva.
// Siempre responde lo mismo: no se revela si el mail tiene cuenta o no.
export default function OlvideMiClave() {
  const [email, setEmail] = useState("");
  const [enviado, setEnviado] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);

  async function enviar(e: React.FormEvent) {
    e.preventDefault(); setCargando(true); setMsg(null);
    const { error } = await supabaseBrowser().auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/login/nueva-clave`,
    });
    setCargando(false);
    // Solo se muestran errores que no dicen nada de la cuenta (límite de envíos o falla de red).
    if (error && (error.status === 429 || /rate limit|too many|fetch|network/i.test(error.message))) {
      return setMsg("Pediste muchos correos seguidos o no hay conexión. Esperá unos minutos y probá de nuevo.");
    }
    setEnviado(true);
  }

  const input = "w-full rounded-lg border border-line bg-panel px-3 py-2.5 text-sm outline-none focus:border-accent";
  return (
    <main className="grid min-h-screen place-items-center px-4">
      <div className="absolute right-4 top-4"><ThemeToggle /></div>
      <form onSubmit={enviar} className="w-full max-w-sm space-y-3 rounded-2xl border border-line bg-panel p-6">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo-sin-fondo.png" alt="De Todo Un Poquito" className="mx-auto h-24 w-auto dark:invert" />
        <h1 className="text-xl font-bold">Recuperar contraseña</h1>
        {enviado ? (
          <p className="text-sm">Si ese correo tiene una cuenta, te mandamos un link para elegir una contraseña nueva. Revisá también la carpeta de spam.</p>
        ) : (
          <>
            <p className="text-sm text-muted">Escribí el correo con el que te registraste y te mandamos un link para elegir una contraseña nueva.</p>
            <input className={input} type="email" placeholder="Correo" value={email} onChange={(e) => setEmail(e.target.value)} required />
            {msg && <p className="text-sm text-accent">{msg}</p>}
            <button disabled={cargando} className="w-full rounded-lg bg-accent py-2.5 text-sm font-semibold text-accent-fg disabled:opacity-60">
              {cargando ? "Enviando..." : "Enviarme el link"}
            </button>
          </>
        )}
        <Link href="/login" className="block w-full text-center text-sm text-muted hover:text-fg">Volver a ingresar</Link>
      </form>
    </main>
  );
}
