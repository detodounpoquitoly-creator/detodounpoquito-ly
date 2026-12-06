"use client";
import { useMemo, useState } from "react";
import { Bell, BellOff, CalendarPlus, Check, ChevronLeft, ChevronRight, Trash2 } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import BuscadorProducto from "@/components/panel/BuscadorProducto";
import { descargarIcs } from "@/lib/ics";
import { linkTienda } from "@/lib/crecimiento";
import type { ProdWeb } from "./mis-mascotas";

export type Cuidado = {
  id_cuidado: number; id_mascota: number; tipo: string; titulo: string; fecha: string;
  cada_dias: number | null; recordar: boolean; id_producto: number | null;
};

// Tipos con lo que se sugiere al elegirlos (se puede cambiar todo).
export const TIPOS: Record<string, { emoji: string; label: string; dias: number | null; color: string }> = {
  pipeta: { emoji: "💧", label: "Pipeta", dias: 30, color: "bg-neutral-500" },
  bano: { emoji: "🛁", label: "Baño", dias: 30, color: "bg-neutral-500" },
  antiparasitario: { emoji: "💊", label: "Antiparasitario", dias: 90, color: "bg-neutral-500" },
  vacuna: { emoji: "💉", label: "Vacuna", dias: 365, color: "bg-neutral-500" },
  unas: { emoji: "✂️", label: "Corte de uñas", dias: 30, color: "bg-neutral-500" },
  otro: { emoji: "📌", label: "Otro", dias: null, color: "bg-neutral-500" },
};

const DIA = 86_400_000;
const aFecha = (s: string) => new Date(s + "T12:00");
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const hoyIso = () => iso(new Date());
const corta = (s: string) => aFecha(s).toLocaleDateString("es-AR", { day: "numeric", month: "short" });
const proxima = (c: Cuidado) => iso(new Date(aFecha(c.fecha).getTime() + (c.cada_dias ?? 0) * DIA));
const faltan = (s: string) => Math.round((aFecha(s).getTime() - aFecha(hoyIso()).getTime()) / DIA);
const campo = "w-full rounded-lg border border-line bg-panel px-3 py-2 text-sm outline-none focus:border-accent";

// Días del mes en los que toca cada cuidado (desde la próxima fecha, repitiendo cada `cada_dias`).
function marcasDelMes(cuidados: Cuidado[], anio: number, mes: number) {
  const ini = new Date(anio, mes, 1, 12).getTime(), fin = new Date(anio, mes + 1, 0, 12).getTime();
  const marcas = new Map<number, Cuidado[]>();
  for (const c of cuidados) {
    let t = aFecha(proxima(c)).getTime();
    const paso = (c.cada_dias ?? 0) * DIA;
    if (paso && t < ini) t += Math.ceil((ini - t) / paso) * paso;
    for (; t <= fin; t += paso) {
      if (t >= ini) { const d = new Date(t).getDate(); marcas.set(d, [...(marcas.get(d) ?? []), c]); }
      if (!paso) break;
    }
  }
  return marcas;
}

export default function CalendarioMascota({ mascota, cuidados, productos, onCambio }: {
  mascota: { id_mascota: number; nombre: string }; cuidados: Cuidado[]; productos: ProdWeb[]; onCambio: () => void;
}) {
  const sb = supabaseBrowser();
  const hoy = new Date();
  const [mes, setMes] = useState({ anio: hoy.getFullYear(), mes: hoy.getMonth() });
  const [diaSel, setDiaSel] = useState<number | null>(null);
  const [nuevo, setNuevo] = useState<null | { tipo: string; titulo: string; fecha: string; cada: string; recordar: boolean }>(null);
  const [prod, setProd] = useState<ProdWeb | null>(null);
  const [msg, setMsg] = useState("");

  const marcas = useMemo(() => marcasDelMes(cuidados, mes.anio, mes.mes), [cuidados, mes]);
  const primerDia = (new Date(mes.anio, mes.mes, 1).getDay() + 6) % 7; // semana desde el lunes
  const diasMes = new Date(mes.anio, mes.mes + 1, 0).getDate();
  const esEsteMes = mes.anio === hoy.getFullYear() && mes.mes === hoy.getMonth();
  const ordenados = [...cuidados].sort((a, b) => proxima(a).localeCompare(proxima(b)));
  const visibles = diaSel ? ordenados.filter((c) => marcas.get(diaSel)?.includes(c)) : ordenados;
  const mover = (n: number) => { setDiaSel(null); setMes(({ anio, mes: m }) => { const d = new Date(anio, m + n, 1); return { anio: d.getFullYear(), mes: d.getMonth() }; }); };

  async function correr(p: PromiseLike<{ error: { message: string } | null }>) {
    const { error } = await p;
    if (error) return setMsg(error.message);
    setMsg(""); onCambio();
  }

  function abrirNuevo(tipo = "pipeta") {
    const t = TIPOS[tipo];
    setProd(null);
    setNuevo({ tipo, titulo: t.label, fecha: hoyIso(), cada: t.dias ? String(t.dias) : "", recordar: true });
  }

  async function guardar() {
    if (!nuevo) return;
    const cada = nuevo.cada ? Number(nuevo.cada) : null;
    if (!nuevo.titulo.trim() || (cada !== null && !(cada >= 1 && cada <= 730))) return setMsg("Completá el nombre y los días (1 a 730).");
    await correr(sb.from("cuidados_mascota").insert({
      id_mascota: mascota.id_mascota, tipo: nuevo.tipo, titulo: nuevo.titulo.trim(), fecha: nuevo.fecha,
      cada_dias: cada, recordar: nuevo.recordar, id_producto: prod?.id_producto ?? null,
    }));
    setNuevo(null);
  }

  function alCalendario(c: Cuidado) {
    descargarIcs({
      titulo: `${TIPOS[c.tipo]?.emoji ?? "🐾"} ${c.titulo} de ${mascota.nombre}`,
      descripcion: `Recordatorio de De Todo Un Poquito.${c.id_producto ? " Pedilo desde la tienda." : ""}`,
      fecha: aFecha(proxima(c)), cadaDias: c.cada_dias,
      url: c.id_producto ? linkTienda({ repetir: c.id_producto }) : linkTienda(),
    });
  }

  return (
    <div className="space-y-3">
      <div className="grid gap-4 md:grid-cols-[minmax(0,17rem)_1fr]">
        {/* Mes */}
        <div className="rounded-xl border border-line p-3">
          <div className="mb-2 flex items-center justify-between">
            <button type="button" aria-label="Mes anterior" onClick={() => mover(-1)} className="rounded-md p-1 hover:bg-hover"><ChevronLeft size={16} /></button>
            <p className="text-sm font-semibold capitalize">{new Date(mes.anio, mes.mes, 1).toLocaleDateString("es-AR", { month: "long", year: "numeric" })}</p>
            <button type="button" aria-label="Mes siguiente" onClick={() => mover(1)} className="rounded-md p-1 hover:bg-hover"><ChevronRight size={16} /></button>
          </div>
          <div className="grid grid-cols-7 gap-0.5 text-center text-[11px] text-muted">{["L", "M", "M", "J", "V", "S", "D"].map((d, i) => <span key={i}>{d}</span>)}</div>
          <div key={`${mes.anio}-${mes.mes}`} className="dtup-aparecer mt-1 grid grid-cols-7 gap-0.5 text-center text-sm">
            {Array.from({ length: primerDia }, (_, i) => <span key={`v${i}`} />)}
            {Array.from({ length: diasMes }, (_, i) => i + 1).map((d) => {
              const m = marcas.get(d);
              const esHoy = esEsteMes && d === hoy.getDate();
              return (
                <button key={d} type="button" disabled={!m} onClick={() => setDiaSel(diaSel === d ? null : d)}
                  title={m?.map((c) => c.titulo).join(", ")}
                  className={`relative grid aspect-square place-items-center rounded-md transition
                    ${m ? "font-semibold hover:bg-hover" : "text-muted"} ${esHoy ? "ring-1 ring-accent" : ""} ${diaSel === d ? "bg-accent text-accent-fg hover:bg-accent" : ""}`}>
                  {d}
                  {m && <span className="absolute bottom-0.5 flex gap-0.5">{m.slice(0, 3).map((c) => <span key={c.id_cuidado} className={`size-1.5 rounded-full ${TIPOS[c.tipo]?.color ?? "bg-accent"}`} />)}</span>}
                </button>
              );
            })}
          </div>
        </div>

        {/* Lista */}
        <div className="space-y-2">
          {diaSel && <button type="button" onClick={() => setDiaSel(null)} className="text-xs text-accent hover:underline">Ver todos ({cuidados.length})</button>}
          {visibles.length === 0 && <p className="py-4 text-sm text-muted">Sin cuidados cargados. Agregá la pipeta, el baño o la vacuna y te avisamos cuando toque.</p>}
          {visibles.map((c) => {
            const p = proxima(c), f = faltan(p), t = TIPOS[c.tipo] ?? TIPOS.otro;
            return (
              <div key={c.id_cuidado} className="dtup-aparecer flex flex-wrap items-center gap-2 rounded-lg border border-line p-2.5 text-sm">
                <span className="text-xl" aria-hidden>{t.emoji}</span>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{c.titulo}</p>
                  <p className={f <= 3 ? "text-accent" : "text-muted"}>
                    {c.cada_dias ? `Última ${corta(c.fecha)} · ` : ""}{f < 0 ? `Vencido hace ${-f} ${f === -1 ? "día" : "días"}` : f === 0 ? "Hoy" : `${corta(p)} (en ${f} ${f === 1 ? "día" : "días"})`}
                    {c.cada_dias ? ` · cada ${c.cada_dias} días` : ""}
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  {c.cada_dias && (
                    <button type="button" title="Lo hice hoy" onClick={() => correr(sb.from("cuidados_mascota").update({ fecha: hoyIso(), ultimo_aviso: null }).eq("id_cuidado", c.id_cuidado))}
                      className="inline-flex items-center gap-1 rounded-md border border-line px-2 py-1 text-xs font-semibold hover:bg-hover"><Check size={13} />Hecho hoy</button>
                  )}
                  <button type="button" title={c.recordar ? "Recordatorio activado: tocá para apagarlo" : "Activar recordatorio"} aria-pressed={c.recordar}
                    onClick={() => correr(sb.from("cuidados_mascota").update({ recordar: !c.recordar }).eq("id_cuidado", c.id_cuidado))}
                    className={`rounded-md p-1.5 ${c.recordar ? "text-accent dtup-campana" : "text-muted"} hover:bg-hover`}>{c.recordar ? <Bell size={15} /> : <BellOff size={15} />}</button>
                  <button type="button" title="Guardar en el calendario del celular (con alarma)" onClick={() => alCalendario(c)} className="rounded-md p-1.5 text-muted hover:bg-hover hover:text-fg"><CalendarPlus size={15} /></button>
                  <button type="button" title="Quitar" onClick={() => correr(sb.from("cuidados_mascota").delete().eq("id_cuidado", c.id_cuidado))} className="rounded-md p-1.5 text-muted hover:bg-hover hover:text-accent"><Trash2 size={15} /></button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {!nuevo ? (
        <div className="flex flex-wrap gap-1.5">
          {Object.entries(TIPOS).map(([k, t]) => (
            <button key={k} type="button" onClick={() => abrirNuevo(k)} className="rounded-full border border-line px-3 py-1 text-xs hover:border-accent hover:bg-hover">+ {t.emoji} {t.label}</button>
          ))}
        </div>
      ) : (
        <div className="dtup-aparecer space-y-3 rounded-xl border border-accent/40 p-3">
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="text-xs text-muted">Tipo
              <select className={campo} value={nuevo.tipo} onChange={(e) => {
                const t = TIPOS[e.target.value];
                setNuevo({ ...nuevo, tipo: e.target.value, titulo: Object.values(TIPOS).some((x) => x.label === nuevo.titulo) ? t.label : nuevo.titulo, cada: t.dias ? String(t.dias) : nuevo.cada });
              }}>
                {Object.entries(TIPOS).map(([k, t]) => <option key={k} value={k}>{t.emoji} {t.label}</option>)}
              </select>
            </label>
            <label className="text-xs text-muted">Nombre (ej. Pipeta Power)
              <input className={campo} value={nuevo.titulo} maxLength={60} onChange={(e) => setNuevo({ ...nuevo, titulo: e.target.value })} />
            </label>
            <label className="text-xs text-muted">{nuevo.cada ? "Última vez que se hizo" : "Fecha"}
              <input type="date" className={campo} value={nuevo.fecha} onChange={(e) => setNuevo({ ...nuevo, fecha: e.target.value })} />
            </label>
            <label className="text-xs text-muted">Se repite cada (días) — vacío: una sola vez
              <input className={campo} inputMode="numeric" value={nuevo.cada} placeholder="ej. 30 = un mes" onChange={(e) => setNuevo({ ...nuevo, cada: e.target.value.replace(/\D/g, "") })} />
            </label>
          </div>
          <BuscadorProducto productos={productos} onSelect={setProd} placeholder="Producto que usa (opcional): ej. Power" />
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="accent-accent" checked={nuevo.recordar} onChange={(e) => setNuevo({ ...nuevo, recordar: e.target.checked })} />
            Activar recordatorio (aviso al celular unos días antes)
          </label>
          {nuevo.cada && nuevo.fecha && <p className="text-xs text-muted">Próxima vez: <b className="text-fg">{corta(iso(new Date(aFecha(nuevo.fecha).getTime() + Number(nuevo.cada) * DIA)))}</b></p>}
          <div className="flex gap-2">
            <button type="button" onClick={() => setNuevo(null)} className="flex-1 rounded-lg border border-line py-2 text-sm hover:bg-hover">Cancelar</button>
            <button type="button" onClick={guardar} className="flex-1 rounded-lg bg-accent py-2 text-sm font-semibold text-accent-fg">Guardar</button>
          </div>
        </div>
      )}
      {msg && <p className="text-sm text-accent">{msg}</p>}
    </div>
  );
}
