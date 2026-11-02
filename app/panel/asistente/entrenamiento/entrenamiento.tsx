"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { normalizarFrase, tablaAsistente, type ComandoAsistente, type EstadoComando } from "@/lib/asistente";

// Acciones que el asistente puede guardar. Fase 1: se guardan, no se ejecutan desde la voz.
const TIPOS_ACCION = [
  { k: "confirmar_stock", label: "Confirmar stock real" },
  { k: "descontar_stock", label: "Descontar stock (futuro)" },
  { k: "agregar_stock", label: "Agregar stock (futuro)" },
  { k: "cambiar_costo", label: "Cambiar costo (futuro)" },
  { k: "cambiar_retencion", label: "Cambiar retención (futuro)" },
  { k: "cambiar_percepcion", label: "Cambiar percepción (futuro)" },
  { k: "cambiar_iva", label: "Cambiar IVA (futuro)" },
  { k: "poner_oferta", label: "Poner en oferta (futuro)" },
];

const ETIQUETA: Record<EstadoComando, string> = { pendiente: "Pendiente", aprobado: "Aprobado", rechazado: "Rechazado" };
const COLOR: Record<EstadoComando, string> = {
  pendiente: "bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300",
  aprobado: "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400",
  rechazado: "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400",
};

// Entrenamiento: frases que el asistente escuchó. El administrador las aprueba, rechaza o agrega a mano.
export default function Entrenamiento() {
  const [comandos, setComandos] = useState<ComandoAsistente[]>([]);
  const [filtro, setFiltro] = useState<EstadoComando | "todos">("pendiente");
  const [frase, setFrase] = useState("");
  const [accion, setAccion] = useState("");
  const [tipo, setTipo] = useState("");
  const [params, setParams] = useState("");
  const [msg, setMsg] = useState("");
  const [cargando, setCargando] = useState(true);

  // Lectura de la memoria; las actualizaciones de estado ocurren después del await.
  const leer = useCallback(() => {
    const sb = supabaseBrowser();
    return tablaAsistente(sb, "asistente_comandos")
      .select("id,frase,frase_norm,accion,estado,created_at")
      .order("created_at", { ascending: false })
      .limit(500)
      .then((r) => r) as unknown as Promise<{ data: ComandoAsistente[] | null; error: { message: string } | null }>;
  }, []);

  const aplicarLectura = useCallback((r: { data: ComandoAsistente[] | null; error: { message: string } | null }) => {
    if (r.error) setMsg("No se pudo leer la memoria del asistente. Falta crear la tabla (migración pendiente).");
    setComandos(r.data ?? []);
    setCargando(false);
  }, []);

  useEffect(() => {
    let vivo = true;
    leer().then((r) => { if (vivo) aplicarLectura(r); });
    return () => { vivo = false; };
  }, [leer, aplicarLectura]);

  const cargar = useCallback(async () => {
    setCargando(true);
    aplicarLectura(await leer());
  }, [leer, aplicarLectura]);

  async function cambiarEstado(c: ComandoAsistente, estado: EstadoComando) {
    const sb = supabaseBrowser();
    const { data: u } = await sb.auth.getUser();
    const { error } = await tablaAsistente(sb, "asistente_comandos")
      .update({ estado, aprobado_por: u.user?.id ?? null, aprobado_at: new Date().toISOString() })
      .eq("id", c.id)
      .then((r) => r) as unknown as { error: { message: string } | null };
    setMsg(error ? `No se pudo cambiar el estado: ${error.message}` : `"${c.frase}": ${ETIQUETA[estado].toLowerCase()}.`);
    if (!error) await cargar();
  }

  async function agregar(e: React.FormEvent) {
    e.preventDefault();
    const f = frase.trim();
    if (!f) return;
    let parametros: Record<string, unknown>;
    try {
      parametros = params.trim() ? JSON.parse(params) : {};
      if (typeof parametros !== "object" || parametros === null || Array.isArray(parametros)) throw new Error();
    } catch {
      setMsg("Los parámetros tienen que ser un objeto JSON, por ejemplo {\"producto\": \"Canario\", \"cantidad\": 20}.");
      return;
    }
    const sb = supabaseBrowser();
    const { error } = await tablaAsistente(sb, "asistente_comandos").upsert(
      { frase: f, frase_norm: normalizarFrase(f), accion: accion.trim() || null, accion_tipo: tipo || null, parametros, estado: "aprobado", aprobado_at: new Date().toISOString() },
      { onConflict: "frase_norm", ignoreDuplicates: false },
    );
    if (error) setMsg(`No se pudo guardar: ${error.message}`);
    else {
      setMsg(`Comando "${f}" guardado como aprobado.`);
      setFrase("");
      setAccion("");
      setTipo("");
      setParams("");
      await cargar();
    }
  }

  const visibles = comandos.filter((c) => filtro === "todos" || c.estado === filtro);
  const input = "rounded-lg border border-line bg-panel px-3 py-2 text-sm";

  return (
    <div className="max-w-4xl space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold">Entrenamiento del asistente</h1>
        <Link href="/panel/asistente" className="text-sm text-muted underline">Volver al asistente</Link>
      </div>
      <p className="text-sm text-muted">
        Acá caen las frases que el asistente no reconoce. Aprobá las que querés que entienda, y rechazá las que no. Un comando solo se reconoce si coincide exactamente con una frase aprobada.
      </p>

      <form onSubmit={agregar} className="flex flex-wrap gap-2 rounded-lg border border-line bg-panel p-3">
        <input value={frase} onChange={(e) => setFrase(e.target.value)} placeholder="Frase (ej: abrir bolsa de canario)" className={`${input} min-w-64 flex-1`} />
        <input value={accion} onChange={(e) => setAccion(e.target.value)} placeholder="Descripción de la acción" className={`${input} w-56`} />
        <select value={tipo} onChange={(e) => setTipo(e.target.value)} className={`${input} w-56`} aria-label="Tipo de acción">
          <option value="">Sin tipo de acción</option>
          {TIPOS_ACCION.map((t) => <option key={t.k} value={t.k}>{t.label}</option>)}
        </select>
        <textarea value={params} onChange={(e) => setParams(e.target.value)} placeholder='Parámetros JSON, ej: {"producto": "Canario", "cantidad": 20}' rows={2} className={`${input} min-w-64 flex-1 font-mono`} />
        <button type="submit" disabled={!frase.trim()} className="rounded-lg border border-accent bg-accent/10 px-3 py-2 text-sm font-semibold text-accent hover:bg-accent/20 disabled:opacity-50">
          Agregar como aprobado
        </button>
      </form>

      <div className="flex gap-2 text-sm">
        {(["pendiente", "aprobado", "rechazado", "todos"] as const).map((k) => (
          <button key={k} onClick={() => setFiltro(k)} className={`rounded-lg border px-3 py-1.5 ${filtro === k ? "border-accent bg-accent/10 font-semibold" : "border-line hover:bg-hover"}`}>
            {k === "todos" ? "Todos" : ETIQUETA[k]} {k !== "todos" && <span className="text-muted">({comandos.filter((c) => c.estado === k).length})</span>}
          </button>
        ))}
      </div>

      {msg && <p className="text-sm">{msg}</p>}

      {cargando ? <p className="text-sm text-muted">Cargando…</p> : visibles.length === 0 ? (
        <p className="text-sm text-muted">No hay comandos en este estado.</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-line">
          <table className="w-full text-sm">
            <thead className="bg-hover/40 text-left text-xs uppercase text-muted">
              <tr><th className="p-2">Frase</th><th className="p-2">Acción</th><th className="p-2">Estado</th><th className="p-2">Creado</th><th className="p-2 text-right">Acciones</th></tr>
            </thead>
            <tbody>
              {visibles.map((c) => (
                <tr key={c.id} className="border-t border-line">
                  <td className="p-2">{c.frase}</td>
                  <td className="p-2 text-muted">{c.accion ?? "—"}</td>
                  <td className="p-2"><span className={`rounded px-2 py-0.5 text-xs font-semibold ${COLOR[c.estado]}`}>{ETIQUETA[c.estado]}</span></td>
                  <td className="p-2 text-muted">{new Date(c.created_at).toLocaleString("es-AR")}</td>
                  <td className="p-2 text-right">
                    <div className="flex justify-end gap-2">
                      {c.estado !== "aprobado" && <button onClick={() => cambiarEstado(c, "aprobado")} className="rounded border border-line px-2 py-1 hover:bg-hover">Aprobar</button>}
                      {c.estado !== "rechazado" && <button onClick={() => cambiarEstado(c, "rechazado")} className="rounded border border-line px-2 py-1 hover:bg-hover">Rechazar</button>}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
