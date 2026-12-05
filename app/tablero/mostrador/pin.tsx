"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Delete, Lock } from "lucide-react";

const TECLAS = ["1", "2", "3", "4", "5", "6", "7", "8", "9"];

// Pantalla de bloqueo de la caja: teclado numérico, 4 a 8 dígitos.
export default function Pin({ admin, faltaMigracion }: { admin: boolean; faltaMigracion: boolean }) {
  const router = useRouter();
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);

  function tecla(d: string) {
    if (pin.length >= 8) return;
    setError("");
    setPin((p) => p + d);
  }

  async function entrar() {
    if (pin.length < 4 || enviando) return;
    setEnviando(true);
    setError("");
    const res = await fetch("/api/caja/pin", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pin }),
    });
    const r = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      setEnviando(false);
      setPin("");
      setError(r.error ?? "No se pudo desbloquear la caja.");
      return;
    }
    router.refresh();
  }

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-sm flex-col px-5 py-6">
      <header className="flex items-center justify-between">
        <Link href="/tablero" className="flex items-center gap-2 text-sm text-muted hover:text-fg">
          <ArrowLeft size={16} /> Tablero
        </Link>
        <span className="text-[11px] font-semibold uppercase tracking-[0.22em] text-muted">Mostrador</span>
      </header>

      <main className="flex flex-1 flex-col justify-center py-8">
        <div className="flex flex-col items-center text-center">
          <span className="grid size-14 place-items-center rounded-2xl border border-line bg-panel">
            <Lock size={24} />
          </span>
          <h1 className="mt-4 text-2xl font-bold">Caja con PIN</h1>
          <p className="mt-1 text-sm text-muted">Ingresá el PIN para abrir la caja del día.</p>
        </div>

        {faltaMigracion && (
          <p className="mt-6 rounded-xl border border-line bg-panel px-4 py-3 text-sm">
            Falta correr la migración <b>20261205_caja_y_fraccion.sql</b> en el SQL Editor de Supabase.
          </p>
        )}

        <div className="mt-6 flex items-center justify-center gap-2" aria-label={`${pin.length} dígitos ingresados`}>
          {Array.from({ length: 8 }).map((_, i) => (
            <span
              key={i}
              className={`size-2.5 rounded-full ${i < pin.length ? "bg-fg" : "bg-line"}`}
            />
          ))}
        </div>

        <div className="mt-6 grid grid-cols-3 gap-2">
          {TECLAS.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => tecla(t)}
              className="h-16 rounded-2xl border border-line bg-panel text-2xl font-semibold hover:bg-hover active:bg-hover"
            >
              {t}
            </button>
          ))}
          <button
            type="button"
            onClick={() => tecla("0")}
            className="h-16 rounded-2xl border border-line bg-panel text-2xl font-semibold hover:bg-hover active:bg-hover"
          >
            0
          </button>
          <button
            type="button"
            onClick={() => { setPin((p) => p.slice(0, -1)); setError(""); }}
            className="grid h-16 place-items-center rounded-2xl border border-line bg-panel text-muted hover:bg-hover active:bg-hover"
            aria-label="Borrar un dígito"
          >
            <Delete size={22} />
          </button>
          <button
            type="button"
            onClick={entrar}
            disabled={pin.length < 4 || enviando || faltaMigracion}
            className="h-16 rounded-2xl bg-fg text-lg font-bold text-panel hover:opacity-90 active:opacity-80 disabled:opacity-40"
          >
            {enviando ? "…" : "Entrar"}
          </button>
        </div>

        {error && <p className="mt-4 text-center text-sm font-semibold">{error}</p>}
        {admin && !error && (
          <p className="mt-4 text-center text-xs text-muted">PIN inicial 1234. Se cambia desde la caja abierta.</p>
        )}
      </main>
    </div>
  );
}
