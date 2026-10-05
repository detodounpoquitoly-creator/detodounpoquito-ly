"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/client";
import ThemeToggle from "@/components/theme-toggle";
export default function Login() {
  const router = useRouter();
  const [modo, setModo] = useState<"entrar" | "registro">("entrar");
  const [email, setEmail] = useState(""); const [pass, setPass] = useState(""); const [nombre, setNombre] = useState("");
  const [msg, setMsg] = useState<string | null>(null); const [cargando, setCargando] = useState(false);
  async function enviar(e: React.FormEvent) {
    e.preventDefault(); setCargando(true); setMsg(null);
    const sb = supabaseBrowser();
    const { error } = modo === "entrar"
      ? await sb.auth.signInWithPassword({ email, password: pass })
      : await sb.auth.signUp({ email, password: pass, options: { data: { nombre } } });
    setCargando(false);
    if (error) return setMsg(error.message);
    if (modo === "registro") setMsg("Cuenta creada. Si te pedimos confirmar el correo, revisá tu mail.");
    router.push("/"); router.refresh();
  }
  const input = "w-full rounded-lg border border-line bg-panel px-3 py-2.5 text-sm outline-none focus:border-accent";
  return (
    <main className="grid min-h-screen place-items-center px-4">
      <div className="absolute right-4 top-4"><ThemeToggle /></div>
      <form onSubmit={enviar} className="w-full max-w-sm space-y-3 rounded-2xl border border-line bg-panel p-6">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo.png" alt="De Todo Un Poquito" className="mx-auto h-24 w-auto dark:invert" />
        <h1 className="text-xl font-bold">{modo === "entrar" ? "Ingresar" : "Crear cuenta"}</h1>
        {modo === "registro" && <input className={input} placeholder="Nombre" value={nombre} onChange={(e) => setNombre(e.target.value)} required />}
        <input className={input} type="email" placeholder="Correo" value={email} onChange={(e) => setEmail(e.target.value)} required />
        <input className={input} type="password" placeholder="Contraseña (mín. 6)" minLength={6} value={pass} onChange={(e) => setPass(e.target.value)} required />
        {msg && <p className="text-sm text-accent">{msg}</p>}
        <button disabled={cargando} className="w-full rounded-lg bg-accent py-2.5 text-sm font-semibold text-accent-fg disabled:opacity-60">
          {cargando ? "..." : modo === "entrar" ? "Entrar" : "Registrarme"}
        </button>
        <button type="button" onClick={() => setModo(modo === "entrar" ? "registro" : "entrar")} className="w-full text-sm text-muted hover:text-fg">
          {modo === "entrar" ? "¿No tenés cuenta? Registrate" : "Ya tengo cuenta"}
        </button>
      </form>
    </main>
  );
}
