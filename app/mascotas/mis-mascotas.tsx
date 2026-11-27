"use client";
import { useEffect, useState } from "react";
import { Trash2 } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import BuscadorProducto from "@/components/panel/BuscadorProducto";
import AvisosOfertas from "@/components/avisos-ofertas";
import CalendarioMascota, { type Cuidado } from "./calendario-mascota";

export type ProdWeb = { id_producto: number; nombre: string; categoria: string | null };
type Mascota = { id_mascota: number; nombre: string; especie: string; id_producto: number | null; dias_duracion: number | null };
type Repo = { id_mascota: number; producto: string; fecha_estimada: string; dias_restantes: number };
const ESPECIES = [["perro", "Perro", "🐶"], ["gato", "Gato", "🐱"], ["otro", "Otro", "🐾"]] as const;
const emoji = (e: string) => ESPECIES.find(([k]) => k === e)?.[2] ?? "🐾";
const campo = "w-full rounded-lg border border-line bg-panel px-3 py-2.5 text-sm outline-none focus:border-accent";
const fecha = (s: string) => new Date(s + "T12:00").toLocaleDateString("es-AR", { day: "numeric", month: "long" });

// Alimento de la mascota (opcional): producto + cada cuántos días se compra. Sirve para el alta y para cambiarlo.
function CamposAlimento({ productos, onProd, dias, onDias }: { productos: ProdWeb[]; onProd: (p: ProdWeb | null) => void; dias: string; onDias: (d: string) => void }) {
  return (
    <>
      <BuscadorProducto productos={productos} onSelect={onProd} placeholder="¿Qué alimento come? Buscalo por nombre o marca (opcional)" />
      <label className="block text-sm">¿Cada cuántos días comprás ese alimento?
        <input className={campo + " mt-1"} inputMode="numeric" value={dias} onChange={(e) => onDias(e.target.value.replace(/\D/g, ""))} />
        <span className="text-xs text-muted">Contamos desde tu última compra de ese producto en la tienda (o desde hoy si todavía no lo compraste acá).</span>
      </label>
    </>
  );
}

export default function MisMascotas({ productos }: { productos: ProdWeb[] }) {
  const sb = supabaseBrowser();
  const [mascotas, setMascotas] = useState<Mascota[] | null>(null);
  const [repos, setRepos] = useState<Record<number, Repo>>({});
  const [cuidados, setCuidados] = useState<Cuidado[]>([]);
  const [f, setF] = useState({ nombre: "", especie: "perro", dias: "30" });
  const [prod, setProd] = useState<ProdWeb | null>(null);
  const [form, setForm] = useState(0); // cambia para vaciar el buscador
  const [alimento, setAlimento] = useState<{ id: number; actual: number | null; nombreActual: string | null; prod: ProdWeb | null; dias: string } | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [env, setEnv] = useState(false);

  async function cargar() {
    const [m, r, c] = await Promise.all([
      sb.from("mascotas_cliente").select("id_mascota,nombre,especie,id_producto,dias_duracion").order("id_mascota"),
      sb.rpc("reposiciones"),
      sb.from("cuidados_mascota").select("id_cuidado,id_mascota,tipo,titulo,fecha,cada_dias,recordar,id_producto"),
    ]);
    const error = m.error || r.error || c.error;
    if (error) { setMascotas([]); return setMsg({ ok: false, t: error.message }); }
    setMascotas((m.data ?? []) as Mascota[]);
    setRepos(Object.fromEntries(((r.data ?? []) as Repo[]).map((x) => [x.id_mascota, x])));
    setCuidados((c.data ?? []) as Cuidado[]);
  }
  // eslint-disable-next-line react-hooks/set-state-in-effect, react-hooks/exhaustive-deps
  useEffect(() => { cargar(); }, []);

  async function guardar() {
    const dias = Number(f.dias);
    if (!f.nombre.trim()) return setMsg({ ok: false, t: "Poné el nombre de tu mascota." });
    if (prod && !(dias >= 1 && dias <= 365)) return setMsg({ ok: false, t: "Los días del alimento van de 1 a 365." });
    setEnv(true); setMsg(null);
    const { error } = await sb.from("mascotas_cliente").insert({
      nombre: f.nombre.trim(), especie: f.especie, id_producto: prod?.id_producto ?? null, dias_duracion: prod ? dias : null,
    });
    setEnv(false);
    if (error) return setMsg({ ok: false, t: error.message });
    setF({ nombre: "", especie: f.especie, dias: "30" }); setProd(null); setForm((n) => n + 1);
    setMsg({ ok: true, t: "¡Listo! Ahora cargale la pipeta, el baño o la vacuna en su calendario." });
    cargar();
  }

  // Si no se elige otro producto, se conserva el alimento actual (solo cambian los días).
  // quitar = true borra el alimento a propósito.
  async function guardarAlimento(quitar = false) {
    if (!alimento) return;
    const dias = Number(alimento.dias);
    const id = quitar ? null : (alimento.prod?.id_producto ?? alimento.actual);
    if (id != null && !(dias >= 1 && dias <= 365)) return setMsg({ ok: false, t: "Los días del alimento van de 1 a 365." });
    const { error } = await sb.from("mascotas_cliente")
      .update({ id_producto: id, dias_duracion: id != null ? dias : null, ultimo_aviso: null })
      .eq("id_mascota", alimento.id);
    if (error) return setMsg({ ok: false, t: error.message });
    setAlimento(null); setMsg(null); cargar();
  }

  async function borrar(m: Mascota) {
    if (!window.confirm(`¿Quitar a ${m.nombre} y su calendario?`)) return;
    const { error } = await sb.from("mascotas_cliente").delete().eq("id_mascota", m.id_mascota);
    if (error) return setMsg({ ok: false, t: error.message });
    cargar();
  }

  if (mascotas === null) return <p className="text-sm text-muted">Cargando…</p>;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-panel p-3 text-sm">
        <span className="text-muted">Para recibir los recordatorios en este celular, activá los avisos:</span>
        <AvisosOfertas texto="Activar recordatorios" />
      </div>

      {mascotas.map((m) => {
        const r = repos[m.id_mascota];
        return (
          <section key={m.id_mascota} className="dtup-aparecer space-y-3 rounded-2xl border border-line bg-panel p-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="flex items-center gap-2 text-lg font-bold"><span className="dtup-salto text-2xl" aria-hidden>{emoji(m.especie)}</span>Calendario de {m.nombre}</h2>
              <button aria-label={`Quitar a ${m.nombre}`} onClick={() => borrar(m)} className="text-muted hover:text-accent"><Trash2 size={16} /></button>
            </div>
            {alimento?.id === m.id_mascota ? (
              <div className="space-y-2 rounded-xl border border-line p-3">
                {alimento.nombreActual && <p className="text-sm">Alimento actual: <b>{alimento.nombreActual}</b>. Buscá otro solo si querés cambiarlo.</p>}
                <CamposAlimento productos={productos} onProd={(p) => setAlimento({ ...alimento, prod: p })} dias={alimento.dias} onDias={(d) => setAlimento({ ...alimento, dias: d })} />
                <div className="flex gap-2">
                  <button onClick={() => setAlimento(null)} className="flex-1 rounded-lg border border-line py-2 text-sm hover:bg-hover">Cancelar</button>
                  <button onClick={() => guardarAlimento()} className="flex-1 rounded-lg bg-accent py-2 text-sm font-semibold text-accent-fg">Guardar alimento</button>
                </div>
                {alimento.actual != null && <button onClick={() => guardarAlimento(true)} className="text-xs text-muted hover:text-accent hover:underline">Quitar alimento</button>}
              </div>
            ) : (
              <p className="flex flex-wrap items-center gap-x-2 text-sm">
                <span aria-hidden>🍖</span>
                {r ? <span className={r.dias_restantes <= 3 ? "text-accent" : "text-muted"}>
                  <b className="text-fg">{r.producto}</b> · {r.dias_restantes > 0 ? `se termina cerca del ${fecha(r.fecha_estimada)} (en ~${r.dias_restantes} ${r.dias_restantes === 1 ? "día" : "días"})` : "ya se debería estar terminando"}
                </span> : <span className="text-muted">Sin alimento cargado.</span>}
                <button onClick={() => setAlimento({ id: m.id_mascota, actual: m.id_producto, nombreActual: m.id_producto != null ? (productos.find((p) => p.id_producto === m.id_producto)?.nombre ?? r?.producto ?? null) : null, prod: null, dias: String(m.dias_duracion ?? 30) })} className="text-xs text-accent hover:underline">{r ? "Cambiar" : "Agregar alimento"}</button>
              </p>
            )}
            <CalendarioMascota mascota={m} cuidados={cuidados.filter((c) => c.id_mascota === m.id_mascota)} productos={productos} onCambio={cargar} />
          </section>
        );
      })}

      <div className="space-y-3 rounded-xl border border-line bg-panel p-4">
        <p className="font-semibold">{mascotas.length ? "Agregar otra mascota" : "Agregá tu mascota"}</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <input className={campo} placeholder="Nombre (ej. Firulais)" value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} maxLength={40} />
          <select className={campo} value={f.especie} onChange={(e) => setF({ ...f, especie: e.target.value })}>
            {ESPECIES.map(([k, l, e]) => <option key={k} value={k}>{e} {l}</option>)}
          </select>
        </div>
        <div key={form} className="space-y-3"><CamposAlimento productos={productos} onProd={setProd} dias={f.dias} onDias={(d) => setF({ ...f, dias: d })} /></div>
        <button onClick={guardar} disabled={env} className="w-full rounded-lg bg-accent py-3 text-sm font-semibold text-accent-fg disabled:opacity-50">{env ? "Guardando…" : "Guardar mascota"}</button>
        {msg && <p className={`text-sm ${msg.ok ? "" : "text-accent"}`}>{msg.t}</p>}
      </div>
    </div>
  );
}
