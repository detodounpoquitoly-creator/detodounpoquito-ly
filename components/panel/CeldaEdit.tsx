"use client";

import { useState } from "react";

// Celda editable de las vistas nuevas: se guarda sola al salir del campo (o con Enter) y muestra ✓ o el error.
export type TipoCelda = "texto" | "numero" | "fecha" | "bool" | "select";

export default function CeldaEdit({ valor, tipo = "texto", opciones, onGuardar, ancho = "w-28", titulo }: {
  valor: string | number | boolean | null | undefined;
  tipo?: TipoCelda;
  opciones?: { v: string; l: string }[];
  // Devuelve null si guardó bien, o el mensaje de error.
  onGuardar: (v: string | boolean) => Promise<string | null>;
  ancho?: string;
  titulo?: string;
}) {
  const [err, setErr] = useState("");
  const [ok, setOk] = useState(false);
  const base = valor == null ? "" : String(valor);

  async function guardar(v: string | boolean) {
    setErr(""); setOk(false);
    const e = await onGuardar(v);
    if (e) setErr(e); else { setOk(true); setTimeout(() => setOk(false), 1500); }
  }

  const cls = `rounded border border-line bg-panel px-1 py-0.5 font-mono text-xs ${ancho}`;
  return (
    <span className="inline-flex items-center gap-1" title={titulo}>
      {tipo === "bool" ? (
        <input type="checkbox" defaultChecked={!!valor} onChange={(e) => guardar(e.target.checked)} />
      ) : tipo === "select" ? (
        <select defaultValue={base} onChange={(e) => guardar(e.target.value)} className={cls}>
          {!(opciones ?? []).some((o) => o.v === base) && <option value={base}>{base || "—"}</option>}
          {(opciones ?? []).map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}
        </select>
      ) : (
        <input key={base} type={tipo === "fecha" ? "date" : "text"} inputMode={tipo === "numero" ? "decimal" : undefined}
          defaultValue={tipo === "fecha" ? base.slice(0, 10) : base} className={cls}
          onBlur={(e) => { if (e.target.value !== (tipo === "fecha" ? base.slice(0, 10) : base)) guardar(e.target.value); }}
          onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} />
      )}
      {ok && <span className="text-neutral-600" title="Guardado">✓</span>}
      {err && <span className="text-accent" title={err}>⚠ {err.slice(0, 48)}</span>}
    </span>
  );
}
