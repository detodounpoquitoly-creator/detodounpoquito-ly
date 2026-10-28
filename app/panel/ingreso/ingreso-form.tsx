"use client";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/client";
import { coincidePalabras } from "@/components/panel/BuscadorProducto";
export type P = { id_producto:number; codigo_interno:string; nombre:string; es_fraccion:boolean; tipo_fraccion:string|null; stock_actual:number };
export default function IngresoForm({ productos }: { productos: P[] }) {
  const router = useRouter();
  const [q, setQ] = useState(""); const [sel, setSel] = useState<P | null>(null);
  const [cant, setCant] = useState(""); const [nota, setNota] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null); const [env, setEnv] = useState(false);
  const res = useMemo(() => {
    return q.trim() ? productos.filter((p) => coincidePalabras(`${p.nombre} ${p.codigo_interno}`, q)).slice(0, 8) : [];
  }, [q, productos]);
  async function guardar() {
    if (!sel) return;
    const n = Number(cant.replace(",", "."));
    if (!(n > 0)) return setMsg({ ok: false, t: "Ingresá una cantidad mayor a cero." });
    setEnv(true); setMsg(null);
    const { data, error } = await supabaseBrowser().rpc("ingresar_mercaderia", { p_id_producto: sel.id_producto, p_cantidad: n, p_nota: nota || null });
    setEnv(false);
    if (error) return setMsg({ ok: false, t: error.message });
    setMsg({ ok: true, t: `Listo. Stock de ${sel.nombre}: ${Number(data)}.` });
    setSel(null); setCant(""); setNota(""); setQ(""); router.refresh();
  }
  const campo = "w-full rounded-lg border border-line bg-panel px-3 py-2.5 text-sm outline-none focus:border-accent";
  return (
    <div className="max-w-xl space-y-3">
      {!sel ? (
        <div className="relative">
          <input className={campo} placeholder="Buscar producto por nombre o código" value={q} onChange={(e) => setQ(e.target.value)} />
          {res.length > 0 && (
            <ul className="absolute z-10 mt-1 w-full overflow-hidden rounded-xl border border-line bg-panel shadow-lg">
              {res.map((p) => (
                <li key={p.id_producto}><button onClick={() => setSel(p)} className="flex w-full justify-between px-4 py-2.5 text-left text-sm hover:bg-hover">
                  <span>{p.nombre}{p.es_fraccion && <em className="ml-2 text-xs not-italic text-muted">fraccionado</em>}</span><span className="text-muted">stock {Number(p.stock_actual)}</span>
                </button></li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <div className="space-y-3 rounded-xl border border-line bg-panel p-4">
          <div className="flex items-center justify-between"><p className="font-semibold">{sel.nombre}</p><button onClick={() => setSel(null)} className="text-sm text-muted hover:text-fg">Cambiar</button></div>
          <p className="text-sm text-muted">Stock actual: {Number(sel.stock_actual)}{sel.es_fraccion ? ` ${sel.tipo_fraccion ?? ""}` : ""}</p>
          <input className={campo} inputMode="decimal" placeholder={sel.es_fraccion ? `Cantidad a ingresar (${sel.tipo_fraccion ?? "decimales permitidos"})` : "Cantidad a ingresar (unidades)"} value={cant} onChange={(e) => setCant(e.target.value)} />
          <input className={campo} placeholder="Nota (proveedor, remito…) — opcional" value={nota} onChange={(e) => setNota(e.target.value)} />
          <button onClick={guardar} disabled={env} className="w-full rounded-lg bg-accent py-3 text-sm font-semibold text-accent-fg disabled:opacity-50">{env ? "Guardando..." : "Ingresar mercadería"}</button>
        </div>
      )}
      {msg && <p className={`text-sm ${msg.ok ? "" : "text-accent"}`}>{msg.t}</p>}
    </div>
  );
}
