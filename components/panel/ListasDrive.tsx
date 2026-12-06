"use client";

import { useState } from "react";

type Accion = { proveedor: string; accion: string; detalle: string; ok?: boolean; error?: string };

const URL_API = "/api/admin/drive/listas/sincronizar";

export function ListasDrive() {
  const [cargando, setCargando] = useState<"plan" | "aplicar" | null>(null);
  const [acciones, setAcciones] = useState<Accion[] | null>(null);
  const [modo, setModo] = useState<"plan" | "aplicado" | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function correr(cual: "plan" | "aplicar") {
    setCargando(cual);
    setError(null);
    try {
      const res = await fetch(URL_API, { method: cual === "plan" ? "GET" : "POST" });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error ?? `La ruta respondió ${res.status}.`);
        setAcciones(null);
        return;
      }
      setAcciones([...(data.acciones ?? []), ...(data.hechas ?? []), ...(data.errores ?? [])] as Accion[]);
      setModo(cual === "plan" ? "plan" : "aplicado");
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo conectar.");
    } finally {
      setCargando(null);
    }
  }

  const errores = (acciones ?? []).filter((a) => a.ok === false);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => correr("plan")}
          disabled={cargando !== null}
          className="rounded-lg border border-line px-3 py-2 text-sm font-semibold disabled:opacity-50"
        >
          {cargando === "plan" ? "Leyendo Drive…" : "Ver plan (no escribe)"}
        </button>
        <button
          type="button"
          onClick={() => correr("aplicar")}
          disabled={cargando !== null}
          className="rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-accent-fg disabled:opacity-50"
        >
          {cargando === "aplicar" ? "Aplicando…" : "Aplicar en Drive"}
        </button>
        <span className="text-xs text-muted">
          Crea Descartes/ y mueve las listas viejas. Deja o actualiza _encabezados.json en cada Listas/.
        </span>
      </div>

      {error && <p className="rounded-lg border border-neutral-300 bg-neutral-50 p-3 text-sm text-neutral-700">{error}</p>}

      {acciones && (
        <div className="space-y-2">
          <p className="text-sm text-muted">
            {modo === "plan" ? "Plan:" : "Resultado:"} {acciones.length} acciones
            {errores.length > 0 ? `, ${errores.length} con error` : ""}.
          </p>
          <div className="overflow-x-auto rounded-xl border border-line">
            <table className="w-full text-sm">
              <thead className="bg-hover text-left">
                <tr>
                  <th className="p-2">Proveedor</th>
                  <th className="p-2">Acción</th>
                  <th className="p-2">Detalle</th>
                  <th className="p-2">Estado</th>
                </tr>
              </thead>
              <tbody>
                {acciones.map((a, i) => (
                  <tr key={i} className="border-t border-line">
                    <td className="p-2 font-medium">{a.proveedor}</td>
                    <td className="p-2">{a.accion}</td>
                    <td className="p-2 text-muted">{a.detalle}</td>
                    <td className="p-2">
                      {a.ok === false ? <span className="text-neutral-600">{a.error ?? "Error"}</span> : a.ok ? "OK" : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
