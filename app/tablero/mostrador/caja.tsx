"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Check, Delete, Eye, EyeOff, KeyRound, Lock, Trash2 } from "lucide-react";

type Movimiento = { id: number; hora: string; importe: number; nota: string | null; usuario: string | null };
type Op = "+" | "-" | "×" | "÷";

const money = (n: number) =>
  `${n < 0 ? "-" : ""}$${Math.abs(n).toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const fechaLegible = (f: string) => {
  const [a, m, d] = f.split("-");
  return a && m && d ? `${d}/${m}/${a}` : f;
};

const horaCorta = (h: string) => (h ?? "").slice(0, 5);

const aNumero = (s: string) => Number(s.replace(",", ".")) || 0;

const aTexto = (n: number) => String(Math.round(n * 100) / 100).replace(".", ",");

export default function Caja({
  fecha,
  fondoInicial,
  movimientos,
  nombre,
  admin,
  faltaMigracion,
}: {
  fecha: string;
  fondoInicial: number;
  movimientos: Movimiento[];
  nombre: string;
  admin: boolean;
  faltaMigracion: boolean;
}) {
  const router = useRouter();
  const [movs, setMovs] = useState<Movimiento[]>(movimientos);
  const [fondo, setFondo] = useState(fondoInicial);
  const [verLista, setVerLista] = useState(true);

  // Calculadora
  const [valor, setValor] = useState("0");
  const [acum, setAcum] = useState<number | null>(null);
  const [op, setOp] = useState<Op | null>(null);
  const [esperando, setEsperando] = useState(false);
  const [nota, setNota] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");

  // Modales
  const [editFondo, setEditFondo] = useState(false);
  const [fondoDraft, setFondoDraft] = useState("");
  const [cambiarPin, setCambiarPin] = useState(false);
  const [pinNuevo, setPinNuevo] = useState("");
  const [pinRepetir, setPinRepetir] = useState("");
  const [pinMsg, setPinMsg] = useState("");
  const [pinError, setPinError] = useState("");

  const total = useMemo(() => fondo + movs.reduce((s, m) => s + m.importe, 0), [fondo, movs]);

  function resultadoActual(): number {
    const actual = aNumero(valor);
    if (acum === null || op === null) return actual;
    switch (op) {
      case "+": return acum + actual;
      case "-": return acum - actual;
      case "×": return acum * actual;
      case "÷": return actual === 0 ? acum : acum / actual;
    }
  }

  function digito(d: string) {
    setError("");
    if (esperando) {
      setValor(d);
      setEsperando(false);
      return;
    }
    setValor((v) => (v === "0" ? d : v.length < 12 ? v + d : v));
  }

  function coma() {
    setError("");
    if (esperando) {
      setValor("0,");
      setEsperando(false);
      return;
    }
    setValor((v) => (v.includes(",") ? v : v + ","));
  }

  function operacion(o: Op) {
    setError("");
    const actual = resultadoActual();
    setAcum(actual);
    setOp(o);
    setValor(aTexto(actual));
    setEsperando(true);
  }

  function borrar() {
    setValor("0");
    setAcum(null);
    setOp(null);
    setEsperando(false);
    setError("");
  }

  function doble() {
    const r = resultadoActual() * 2;
    setAcum(null);
    setOp(null);
    setValor(aTexto(r));
    setEsperando(true);
    setError("");
  }

  async function anotar() {
    const importe = Math.round(resultadoActual() * 100) / 100;
    if (!importe) return setError("Escribí un importe distinto de 0.");
    if (faltaMigracion) return setError("Falta correr la migración en Supabase.");
    setGuardando(true);
    setError("");
    setMsg("");
    const res = await fetch("/api/caja/movimientos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ importe, nota }),
    });
    const r = (await res.json().catch(() => ({}))) as { error?: string; movimiento?: Movimiento };
    setGuardando(false);
    if (!res.ok || !r.movimiento) {
      setError(r.error ?? "No se pudo anotar el movimiento.");
      return;
    }
    setMovs((xs) => [...xs, { ...r.movimiento!, importe: Number(r.movimiento!.importe) }]);
    setMsg(`${money(importe)} anotado.`);
    borrar();
    setNota("");
  }

  async function borrarMovimiento(m: Movimiento) {
    if (!window.confirm(`¿Borrar ${money(m.importe)} de las ${horaCorta(m.hora)}?`)) return;
    const res = await fetch(`/api/caja/movimientos/${m.id}`, { method: "DELETE" });
    if (!res.ok) {
      const r = (await res.json().catch(() => ({}))) as { error?: string };
      return setError(r.error ?? "No se pudo borrar el movimiento.");
    }
    setMovs((xs) => xs.filter((x) => x.id !== m.id));
    setMsg("Movimiento borrado.");
  }

  async function guardarFondo() {
    const n = Number(fondoDraft.replace(",", "."));
    if (!Number.isFinite(n) || n < 0) return setError("El fondo tiene que ser un número mayor o igual a 0.");
    const res = await fetch("/api/caja/fondo", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fecha, fondo: n }),
    });
    const r = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) return setError(r.error ?? "No se pudo guardar el fondo.");
    setFondo(n);
    setEditFondo(false);
    setMsg("Fondo del día guardado.");
  }

  async function guardarPin() {
    setPinError("");
    setPinMsg("");
    if (!/^\d{4,8}$/.test(pinNuevo)) return setPinError("El PIN tiene entre 4 y 8 dígitos.");
    if (pinNuevo !== pinRepetir) return setPinError("Los dos PIN no coinciden.");
    const res = await fetch("/api/caja/pin", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nuevo: pinNuevo }),
    });
    const r = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) return setPinError(r.error ?? "No se pudo cambiar el PIN.");
    setPinMsg("PIN cambiado.");
    setPinNuevo("");
    setPinRepetir("");
  }

  async function bloquear() {
    await fetch("/api/caja/pin", { method: "DELETE" });
    router.refresh();
  }

  const tecla = "h-14 rounded-xl border border-line bg-panel text-xl font-semibold hover:bg-hover active:bg-hover";
  const teclaOp = "h-14 rounded-xl border border-line bg-hover text-xl font-semibold hover:opacity-80 active:opacity-70";

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col px-4 py-4 sm:px-6">
      <header className="flex items-center justify-between gap-3">
        <Link href="/tablero" className="flex items-center gap-2 text-sm text-muted hover:text-fg">
          <ArrowLeft size={16} /> Tablero
        </Link>
        <div className="flex items-center gap-2">
          {admin && (
            <button
              type="button"
              onClick={() => { setCambiarPin(true); setPinError(""); setPinMsg(""); }}
              className="flex items-center gap-1.5 rounded-lg border border-line bg-panel px-3 py-2 text-xs font-semibold hover:bg-hover"
            >
              <KeyRound size={14} /> PIN
            </button>
          )}
          <button
            type="button"
            onClick={bloquear}
            className="flex items-center gap-1.5 rounded-lg border border-line bg-panel px-3 py-2 text-xs font-semibold hover:bg-hover"
          >
            <Lock size={14} /> CON PIN
          </button>
        </div>
      </header>

      <section className="mt-4 rounded-2xl border border-line bg-panel p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted">{fechaLegible(fecha)}</p>
            <p className="mt-1 flex items-baseline gap-2">
              <span className="text-lg font-bold tracking-wide">CAJA</span>
              <span className="text-3xl font-bold tabular-nums">{money(fondo)}</span>
            </p>
            <p className="mt-0.5 text-xs text-muted">
              Fondo inicial{admin ? " · tocá para editar" : ""}
            </p>
          </div>
          {admin && (
            <button
              type="button"
              onClick={() => { setFondoDraft(aTexto(fondo)); setEditFondo(true); }}
              className="rounded-lg border border-line px-2.5 py-1.5 text-xs font-semibold hover:bg-hover"
            >
              Editar
            </button>
          )}
        </div>
        <div className="mt-3 flex items-baseline justify-between border-t border-line pt-3">
          <span className="text-sm font-semibold text-muted">Total del día</span>
          <span className="text-2xl font-bold tabular-nums">{money(total)}</span>
        </div>
      </section>

      {(msg || error) && (
        <p className={`mt-3 rounded-xl border border-line px-3 py-2 text-sm ${error ? "font-semibold" : "text-muted"}`}>
          {error || msg}
        </p>
      )}

      {faltaMigracion && (
        <p className="mt-3 rounded-xl border border-line bg-panel px-3 py-2 text-sm">
          Falta correr la migración <b>20261205_caja_y_fraccion.sql</b> en el SQL Editor de Supabase.
        </p>
      )}

      <section className="mt-4 flex-1">
        <div className="flex items-center justify-between">
          <p className="text-sm font-semibold">Movimientos</p>
          <button
            type="button"
            onClick={() => setVerLista((v) => !v)}
            className="flex items-center gap-1.5 rounded-lg border border-line px-2.5 py-1.5 text-xs font-semibold hover:bg-hover"
          >
            {verLista ? <EyeOff size={14} /> : <Eye size={14} />}
            {verLista ? "OCULTAR" : "VER"}
          </button>
        </div>

        {!verLista ? (
          <p className="mt-3 rounded-xl border border-dashed border-line px-3 py-6 text-center text-sm text-muted">
            Lista oculta.
          </p>
        ) : movs.length === 0 ? (
          <p className="mt-3 rounded-xl border border-dashed border-line px-3 py-6 text-center text-sm text-muted">
            Todavía no hay movimientos hoy.
          </p>
        ) : (
          <ul className="mt-2 divide-y divide-line rounded-2xl border border-line bg-panel">
            {movs.map((m) => (
              <li key={m.id} className="flex items-center gap-3 px-3 py-2.5">
                <span className="w-12 shrink-0 text-xs font-semibold tabular-nums text-muted">{horaCorta(m.hora)}</span>
                <span className="min-w-0 flex-1">
                  <span className={`block text-base font-semibold tabular-nums ${m.importe < 0 ? "text-muted" : ""}`}>
                    {money(m.importe)}
                  </span>
                  {m.nota && <span className="block truncate text-xs text-muted">{m.nota}</span>}
                </span>
                <button
                  type="button"
                  onClick={() => borrarMovimiento(m)}
                  className="grid size-9 shrink-0 place-items-center rounded-lg text-muted hover:bg-hover hover:text-fg"
                  aria-label={`Borrar movimiento de ${money(m.importe)}`}
                >
                  <Trash2 size={16} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-4 rounded-2xl border border-line bg-panel p-3">
        <div className="mb-2 flex items-baseline justify-between gap-2 rounded-xl bg-hover px-3 py-2">
          <span className="text-xs font-semibold text-muted">{op ? `${aTexto(acum ?? 0)} ${op}` : "Importe"}</span>
          <span className="truncate text-2xl font-bold tabular-nums">{valor === "" ? "0" : valor}</span>
        </div>
        {op !== null && (
          <p className="mb-2 text-right text-xs text-muted tabular-nums">= {money(resultadoActual())}</p>
        )}
        <p className="mb-2 text-[11px] text-muted">Para un gasto, empezá con −. ANOTAR toma el resultado.</p>

        <div className="grid grid-cols-4 gap-2">
          <button type="button" onClick={borrar} className="col-span-2 h-14 rounded-xl border border-line bg-panel text-sm font-bold hover:bg-hover active:bg-hover">
            BORRAR
          </button>
          <button type="button" onClick={() => operacion("÷")} className={teclaOp} aria-label="Dividir">÷</button>
          <button type="button" onClick={() => operacion("×")} className={teclaOp} aria-label="Multiplicar">×</button>

          <button type="button" onClick={() => digito("7")} className={tecla}>7</button>
          <button type="button" onClick={() => digito("8")} className={tecla}>8</button>
          <button type="button" onClick={() => digito("9")} className={tecla}>9</button>
          <button type="button" onClick={() => operacion("-")} className={teclaOp} aria-label="Restar">−</button>

          <button type="button" onClick={() => digito("4")} className={tecla}>4</button>
          <button type="button" onClick={() => digito("5")} className={tecla}>5</button>
          <button type="button" onClick={() => digito("6")} className={tecla}>6</button>
          <button type="button" onClick={() => operacion("+")} className={teclaOp} aria-label="Sumar">+</button>

          <button type="button" onClick={() => digito("1")} className={tecla}>1</button>
          <button type="button" onClick={() => digito("2")} className={tecla}>2</button>
          <button type="button" onClick={() => digito("3")} className={tecla}>3</button>
          <button type="button" onClick={doble} className="h-14 rounded-xl border border-line bg-panel text-sm font-bold hover:bg-hover active:bg-hover" aria-label="Multiplicar por dos">
            *2
          </button>

          <button type="button" onClick={() => digito("0")} className={`${tecla} col-span-2`}>0</button>
          <button type="button" onClick={coma} className={tecla} aria-label="Coma decimal">,</button>
          <button
            type="button"
            onClick={borrar}
            className="grid h-14 place-items-center rounded-xl border border-line bg-panel text-muted hover:bg-hover active:bg-hover"
            aria-label="Borrar"
          >
            <Delete size={20} />
          </button>
        </div>

        <input
          value={nota}
          onChange={(e) => setNota(e.target.value)}
          placeholder="ESCRIBIR… (nota opcional)"
          maxLength={200}
          className="mt-2 w-full rounded-xl border border-line bg-panel px-3 py-3 text-base"
        />

        <button
          type="button"
          onClick={anotar}
          disabled={guardando || faltaMigracion}
          className="mt-2 flex h-14 w-full items-center justify-center gap-2 rounded-xl bg-fg text-base font-bold text-panel hover:opacity-90 active:opacity-80 disabled:opacity-40"
        >
          <Check size={18} /> {guardando ? "Anotando…" : "ANOTAR"}
        </button>
      </section>

      <p className="mt-3 text-center text-xs text-muted">{nombre} · la caja es solo control de efectivo, no descuenta stock.</p>

      {editFondo && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-label="Fondo inicial">
          <div className="w-full max-w-sm space-y-3 rounded-2xl border border-line bg-panel p-4">
            <p className="font-semibold">Fondo inicial del {fechaLegible(fecha)}</p>
            <input
              inputMode="decimal"
              value={fondoDraft}
              onChange={(e) => setFondoDraft(e.target.value)}
              className="w-full rounded-xl border border-line bg-panel px-3 py-3 text-2xl font-bold"
              autoFocus
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditFondo(false)} className="rounded-lg border border-line px-4 py-2 text-sm">Cancelar</button>
              <button type="button" onClick={guardarFondo} className="rounded-lg bg-fg px-4 py-2 text-sm font-semibold text-panel">Guardar</button>
            </div>
          </div>
        </div>
      )}

      {cambiarPin && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-label="Cambiar PIN">
          <div className="w-full max-w-sm space-y-3 rounded-2xl border border-line bg-panel p-4">
            <p className="font-semibold">Cambiar PIN de la caja</p>
            <input
              inputMode="numeric"
              value={pinNuevo}
              onChange={(e) => setPinNuevo(e.target.value.replace(/\D/g, "").slice(0, 8))}
              placeholder="PIN nuevo (4 a 8 dígitos)"
              className="w-full rounded-xl border border-line bg-panel px-3 py-3 text-base"
              autoFocus
            />
            <input
              inputMode="numeric"
              value={pinRepetir}
              onChange={(e) => setPinRepetir(e.target.value.replace(/\D/g, "").slice(0, 8))}
              placeholder="Repetir PIN nuevo"
              className="w-full rounded-xl border border-line bg-panel px-3 py-3 text-base"
            />
            {pinError && <p className="text-sm font-semibold">{pinError}</p>}
            {pinMsg && <p className="text-sm text-muted">{pinMsg}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setCambiarPin(false)} className="rounded-lg border border-line px-4 py-2 text-sm">Cerrar</button>
              <button type="button" onClick={guardarPin} className="rounded-lg bg-fg px-4 py-2 text-sm font-semibold text-panel">Cambiar</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
