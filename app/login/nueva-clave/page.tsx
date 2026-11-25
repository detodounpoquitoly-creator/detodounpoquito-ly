"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/client";
import ThemeToggle from "@/components/theme-toggle";

// Destino del link del mail de recuperación. Supabase vuelve con ?code=... (PKCE): se canjea por una
// sesión temporal y recién ahí se permite elegir la clave nueva.
export default function NuevaClave() {
  const router = useRouter();
  const [estado, setEstado] = useState<"verificando" | "listo" | "vencido" | "hecho">("verificando");
  const [pass, setPass] = useState(""); const [pass2, setPass2] = useState("");
  const [msg, setMsg] = useState<string | null>(null); const [cargando, setCargando] = useState(false);

  useEffect(() => {
    const sb = supabaseBrowser();
    (async () => {
      const code = new URLSearchParams(window.location.search).get("code");
      // El cliente puede haber canjeado el código solo al iniciar: primero se mira si ya hay sesión.
      let { data: { session } } = await sb.auth.getSession();
      if (!session && code) {
        await sb.auth.exchangeCodeForSession(code);
        ({ data: { session } } = await sb.auth.getSession());
      }
      setEstado(session ? "listo" : "vencido");
    })().catch(() => setEstado("vencido"));
  }, []);

  async function guardar(e: React.FormEvent) {
    e.preventDefault(); setMsg(null);
    if (pass.length < 6) return setMsg("La contraseña tiene que tener al menos 6 caracteres.");
    if (pass !== pass2) return setMsg("Las contraseñas no coinciden.");
    setCargando(true);
    const { error } = await supabaseBrowser().auth.updateUser({ password: pass });
    setCargando(false);
    if (error) return setMsg(/same|different/i.test(error.message) ? "Elegí una contraseña distinta de la anterior." : "No pudimos guardar la contraseña. Pedí un link nuevo e intentá otra vez.");
    setEstado("hecho");
    setTimeout(() => { router.push("/"); router.refresh(); }, 2000);
  }

  const input = "w-full rounded-lg border border-line bg-panel px-3 py-2.5 text-sm outline-none focus:border-accent";
  return (
    <main className="grid min-h-screen place-items-center px-4">
      <div className="absolute right-4 top-4"><ThemeToggle /></div>
      <form onSubmit={guardar} className="w-full max-w-sm space-y-3 rounded-2xl border border-line bg-panel p-6">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo-sin-fondo.png" alt="De Todo Un Poquito" className="mx-auto h-24 w-auto dark:invert" />
        <h1 className="text-xl font-bold">Contraseña nueva</h1>
        {estado === "verificando" && <p className="text-sm text-muted">Verificando el link…</p>}
        {estado === "vencido" && (
          <>
            <p className="text-sm">El link venció o ya se usó. Pedí uno nuevo y probá de nuevo.</p>
            <Link href="/login/olvide" className="block w-full rounded-lg bg-accent py-2.5 text-center text-sm font-semibold text-accent-fg">Pedir un link nuevo</Link>
          </>
        )}
        {estado === "listo" && (
          <>
            <input className={input} type="password" placeholder="Contraseña nueva (mín. 6)" minLength={6} value={pass} onChange={(e) => setPass(e.target.value)} required />
            <input className={input} type="password" placeholder="Repetí la contraseña" minLength={6} value={pass2} onChange={(e) => setPass2(e.target.value)} required />
            {msg && <p className="text-sm text-accent">{msg}</p>}
            <button disabled={cargando} className="w-full rounded-lg bg-accent py-2.5 text-sm font-semibold text-accent-fg disabled:opacity-60">{cargando ? "Guardando..." : "Guardar contraseña"}</button>
          </>
        )}
        {estado === "hecho" && <p className="text-sm">¡Listo! Tu contraseña quedó cambiada. Te llevamos al inicio…</p>}
      </form>
    </main>
  );
}
