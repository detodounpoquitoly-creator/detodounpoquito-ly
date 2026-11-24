"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/client";
import { SECCIONES, CAMPOS_PRODUCTO } from "@/lib/secciones";
import { altaVendedor } from "./acciones";

export type Perfil = { id: string; nombre: string | null; email: string | null; rol: string; permisos: string[] | null };

const INICIALES = ["stock", "ventas", "pedidos"];
const campo = "w-full rounded-lg border border-line bg-bg px-3 py-2.5 text-sm outline-none focus:border-accent";

const CAMPOS_INICIALES = ["productos.datos", "productos.imagen"];

function Casillas({ marcadas, onToggle }: { marcadas: string[]; onToggle: (k: string) => void }) {
  return (
    <div className="space-y-3">
      <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2 lg:grid-cols-3">
        {SECCIONES.map((s) => (
          <label key={s.k} className="flex cursor-pointer items-center gap-2 text-sm">
            <input type="checkbox" className="size-4 accent-[var(--accent)]" checked={marcadas.includes(s.k)} onChange={() => onToggle(s.k)} />
            {s.label}
          </label>
        ))}
      </div>
      {marcadas.includes("productos") && (
        <div className="rounded-lg border border-line p-3">
          <p className="mb-2 text-xs text-muted">En Productos, este vendedor puede ver y editar solo lo que tildes. Lo destildado queda oculto y bloqueado.</p>
          <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
            {CAMPOS_PRODUCTO.map((c) => (
              <label key={c.k} className="flex cursor-pointer items-center gap-2 text-sm">
                <input type="checkbox" className="size-4 accent-[var(--accent)]" checked={marcadas.includes(c.k)} onChange={() => onToggle(c.k)} />
                {c.label}
              </label>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// Al tildar Productos se preseleccionan los campos seguros; al destildarlo se quitan todos los campos.
const alternarLista = (lista: string[], k: string) => {
  if (lista.includes(k)) return lista.filter((x) => x !== k && !(k === "productos" && x.startsWith("productos.")));
  return k === "productos" ? [...lista, k, ...CAMPOS_INICIALES.filter((c) => !lista.includes(c))] : [...lista, k];
};

export default function Usuarios({ perfiles }: { perfiles: Perfil[] }) {
  const router = useRouter();
  const [mapa, setMapa] = useState<Record<string, string[]>>(() => Object.fromEntries(perfiles.map((p) => [p.id, p.permisos ?? []])));
  const [err, setErr] = useState("");

  const [nombre, setNombre] = useState(""); const [email, setEmail] = useState(""); const [pass, setPass] = useState(""); const [admin, setAdmin] = useState(false);
  const [nuevos, setNuevos] = useState<string[]>(INICIALES);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null); const [env, setEnv] = useState(false);

  async function alternar(id: string, k: string) {
    const actual = mapa[id] ?? [];
    const nuevo = alternarLista(actual, k);
    setMapa((m) => ({ ...m, [id]: nuevo })); setErr("");
    const { error } = await supabaseBrowser().from("perfiles").update({ permisos: nuevo }).eq("id", id);
    if (error) { setMapa((m) => ({ ...m, [id]: actual })); setErr(error.message); }
  }

  async function quitar(p: Perfil) {
    if (!window.confirm(`¿Quitar el acceso de ${p.nombre ?? p.email}? Vuelve a ser cliente.`)) return;
    const { error } = await supabaseBrowser().from("perfiles").update({ rol: "cliente", permisos: [] }).eq("id", p.id);
    if (error) return setErr(error.message);
    router.refresh();
  }

  async function alta(e: React.FormEvent) {
    e.preventDefault(); setEnv(true); setMsg(null);
    const r = await altaVendedor({ nombre, email, password: pass, permisos: nuevos, administrador: admin });
    setEnv(false); setMsg({ ok: r.ok, t: r.msg });
    if (r.ok) { setNombre(""); setEmail(""); setPass(""); setNuevos(INICIALES); router.refresh(); }
  }

  return (
    <div className="space-y-6">
      {err && <p className="text-sm text-accent">{err}</p>}

      <div className="space-y-3">
        {perfiles.map((p) => (
          <article key={p.id} className="rounded-xl border border-line bg-panel p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div><p className="font-semibold">{p.nombre ?? "Sin nombre"}</p><p className="text-xs text-muted">{p.email ?? "—"} · {p.rol}</p></div>
              {p.rol === "vendedor" && <button onClick={() => quitar(p)} className="rounded-md border border-line px-3 py-1.5 text-sm text-accent hover:bg-hover">Quitar vendedor</button>}
            </div>
            {p.rol === "administrador"
              ? <p className="text-sm text-muted">Administrador: acceso total.</p>
              : <Casillas marcadas={mapa[p.id] ?? []} onToggle={(k) => alternar(p.id, k)} />}
          </article>
        ))}
      </div>

      <form onSubmit={alta} className="space-y-3 rounded-xl border border-line bg-panel p-4">
        <h2 className="font-semibold">Dar de alta un vendedor</h2>
        <p className="text-xs text-muted">Si el correo ya tiene cuenta en la tienda, esa cuenta pasa a ser vendedor. Si no, se crea con la contraseña inicial.</p>
        <div className="grid gap-3 sm:grid-cols-3">
          <input className={campo} placeholder="Nombre" value={nombre} onChange={(e) => setNombre(e.target.value)} required />
          <input className={campo} type="email" placeholder="Correo" value={email} onChange={(e) => setEmail(e.target.value)} required />
          <input className={campo} type="text" placeholder="Contraseña inicial (mín. 6)" value={pass} onChange={(e) => setPass(e.target.value)} />
          <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" className="size-4 accent-[var(--accent)]" checked={admin} onChange={(e) => setAdmin(e.target.checked)} /> Crear como administrador (acceso total)</label>
        </div>
        <Casillas marcadas={nuevos} onToggle={(k) => setNuevos((c) => alternarLista(c, k))} />
        {msg && <p className={`text-sm ${msg.ok ? "" : "text-accent"}`}>{msg.t}</p>}
        <button disabled={env} className="rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-accent-fg disabled:opacity-50">{env ? "Guardando..." : "Dar de alta"}</button>
      </form>
    </div>
  );
}
