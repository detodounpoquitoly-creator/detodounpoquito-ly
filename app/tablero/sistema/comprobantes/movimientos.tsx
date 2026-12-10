"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, ArrowUpRight, RotateCcw, Search } from "lucide-react";
import { claveTipo, labelTipoComprobante } from "@/lib/tipos-comprobante";

type Prov = { id_proveedor: number; razon_social: string };

type Comprobante = {
  id_comprobante: number;
  id_proveedor: number;
  tipo_comprobante: string;
  numero_comprobante: string | null;
  fecha_comprobante: string | null;
  total_comprobante: number | null;
  estado: string | null;
  proveedores: { razon_social: string } | null;
};

// PostgREST corta en 1000 filas aunque se pida más: si llegan 1000, avisamos que hay que acotar fechas.
const TOPE = 1000;

const money = new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", minimumFractionDigits: 2 });

// Fecha local (Argentina) en formato AAAA-MM-DD, sin pasar por UTC.
function iso(d: Date) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function fechaCorta(f: string | null) {
  if (!f) return "—";
  const [a, m, d] = f.slice(0, 10).split("-");
  return `${d}/${m}/${a}`;
}

type Preset = "30" | "90" | "mes" | "mesAnt" | "anio" | "libre";

function rango(p: Preset): { desde: string; hasta: string } | null {
  const hoy = new Date();
  switch (p) {
    case "30":
    case "90": {
      const d = new Date(hoy);
      d.setDate(d.getDate() - Number(p));
      return { desde: iso(d), hasta: iso(hoy) };
    }
    case "mes":
      return { desde: iso(new Date(hoy.getFullYear(), hoy.getMonth(), 1)), hasta: iso(hoy) };
    case "mesAnt":
      return {
        desde: iso(new Date(hoy.getFullYear(), hoy.getMonth() - 1, 1)),
        hasta: iso(new Date(hoy.getFullYear(), hoy.getMonth(), 0)),
      };
    case "anio":
      return { desde: iso(new Date(hoy.getFullYear(), 0, 1)), hasta: iso(hoy) };
    default:
      return null;
  }
}

const PRESETS: { k: Preset; label: string }[] = [
  { k: "30", label: "30 días" },
  { k: "90", label: "90 días" },
  { k: "mes", label: "Este mes" },
  { k: "mesAnt", label: "Mes anterior" },
  { k: "anio", label: "Este año" },
  { k: "libre", label: "Elegir fechas" },
];

const TONO_ESTADO: Record<string, string> = {
  APROBADO: "bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900",
  REVISAR: "border border-fg",
  PENDIENTE: "bg-neutral-200 text-neutral-800 dark:bg-neutral-800 dark:text-neutral-100",
  BORRADOR: "border border-dashed border-line text-muted",
  ANULADO: "text-muted line-through",
};

const campo = "h-10 rounded-lg border border-line bg-panel px-3 text-sm";

export default function Movimientos({ proveedores }: { proveedores: Prov[] }) {
  const inicial = rango("90")!;
  const [preset, setPreset] = useState<Preset>("90");
  const [desde, setDesde] = useState(inicial.desde);
  const [hasta, setHasta] = useState(inicial.hasta);
  const [idProv, setIdProv] = useState("");
  const [tipo, setTipo] = useState("");
  const [estado, setEstado] = useState("");
  const [texto, setTexto] = useState("");

  // El resultado guarda para qué filtros se leyó: si no coincide con los actuales, está cargando.
  const clave = `${desde}|${hasta}|${idProv}`;
  const [res, setRes] = useState<{ clave: string; filas: Comprobante[]; error: string | null }>({
    clave: "",
    filas: [],
    error: null,
  });
  const cargando = res.clave !== clave;
  const filas = res.filas;
  const error = cargando ? null : res.error;

  // Fechas y proveedor se filtran en la base; tipo, estado y número en pantalla (cambian al instante).
  useEffect(() => {
    const ctrl = new AbortController();
    const qs = new URLSearchParams({ limit: String(TOPE) });
    if (desde) qs.set("desde", desde);
    if (hasta) qs.set("hasta", hasta);
    if (idProv) qs.set("id_proveedor", idProv);
    const k = `${desde}|${hasta}|${idProv}`;
    fetch(`/api/admin/comprobantes?${qs}`, { signal: ctrl.signal })
      .then(async (r) => {
        const j = await r.json().catch(() => null);
        if (!r.ok) throw new Error(j?.error ?? `Error ${r.status}`);
        setRes({ clave: k, filas: Array.isArray(j) ? j : [], error: null });
      })
      .catch((e: unknown) => {
        if ((e as Error).name !== "AbortError") setRes({ clave: k, filas: [], error: (e as Error).message });
      });
    return () => ctrl.abort();
  }, [desde, hasta, idProv]);

  function elegirPreset(p: Preset) {
    setPreset(p);
    const r = rango(p);
    if (r) {
      setDesde(r.desde);
      setHasta(r.hasta);
    }
  }

  // Tipos que aparecen en el período, agrupados por clave ("Factura A" y "FACTURA_A" son el mismo).
  const tipos = useMemo(() => {
    const m = new Map<string, number>();
    for (const f of filas) {
      const k = claveTipo(f.tipo_comprobante ?? "");
      m.set(k, (m.get(k) ?? 0) + 1);
    }
    return [...m.entries()].sort((a, b) => labelTipoComprobante(a[0]).localeCompare(labelTipoComprobante(b[0]), "es"));
  }, [filas]);

  const filtradasSinEstado = useMemo(() => {
    const q = texto.trim().toLowerCase();
    return filas.filter((f) => {
      if (tipo && claveTipo(f.tipo_comprobante ?? "") !== tipo) return false;
      if (q) {
        const enNumero = (f.numero_comprobante ?? "").toLowerCase().includes(q);
        const enProv = (f.proveedores?.razon_social ?? "").toLowerCase().includes(q);
        if (!enNumero && !enProv) return false;
      }
      return true;
    });
  }, [filas, tipo, texto]);

  const estados = useMemo(() => {
    const m = new Map<string, number>();
    for (const f of filtradasSinEstado) {
      const e = f.estado ?? "SIN ESTADO";
      m.set(e, (m.get(e) ?? 0) + 1);
    }
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [filtradasSinEstado]);

  const visibles = useMemo(
    () => (estado ? filtradasSinEstado.filter((f) => (f.estado ?? "SIN ESTADO") === estado) : filtradasSinEstado),
    [filtradasSinEstado, estado],
  );

  const total = visibles.reduce((s, f) => s + Number(f.total_comprobante ?? 0), 0);
  const hayFiltros = !!(idProv || tipo || estado || texto) || preset !== "90";

  function limpiar() {
    elegirPreset("90");
    setIdProv("");
    setTipo("");
    setEstado("");
    setTexto("");
  }

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-6xl flex-col px-5 py-6 sm:px-8">
      <header>
        <Link
          href="/tablero/sistema"
          className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-[0.22em] text-muted hover:text-fg"
        >
          <ArrowLeft size={12} /> Sistema
        </Link>
        <h1 className="mt-1 text-2xl font-bold sm:text-3xl">Movimientos / Comprobantes</h1>
      </header>

      {/* Filtros */}
      <section className="mt-6 space-y-3 rounded-3xl border border-line bg-panel p-4 shadow-[0_18px_40px_-28px_rgba(0,0,0,0.45)]">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Período">
          {PRESETS.map((p) => (
            <button
              key={p.k}
              type="button"
              onClick={() => elegirPreset(p.k)}
              aria-pressed={preset === p.k}
              className={`h-9 rounded-full px-4 text-sm font-semibold touch-manipulation ${
                preset === p.k
                  ? "bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900"
                  : "border border-line hover:bg-hover"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-[auto_auto_1fr_1fr_1.2fr]">
          <label className="flex flex-col gap-1 text-xs text-muted">
            Desde
            <input
              type="date"
              value={desde}
              max={hasta || undefined}
              onChange={(e) => {
                setPreset("libre");
                setDesde(e.target.value);
              }}
              className={campo}
            />
          </label>
          <label className="flex flex-col gap-1 text-xs text-muted">
            Hasta
            <input
              type="date"
              value={hasta}
              min={desde || undefined}
              onChange={(e) => {
                setPreset("libre");
                setHasta(e.target.value);
              }}
              className={campo}
            />
          </label>
          <label className="flex flex-col gap-1 text-xs text-muted">
            Tipo
            <select value={tipo} onChange={(e) => setTipo(e.target.value)} className={campo}>
              <option value="">Todos los tipos</option>
              {tipos.map(([k, n]) => (
                <option key={k} value={k}>
                  {labelTipoComprobante(k)} ({n})
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs text-muted">
            Proveedor
            <select value={idProv} onChange={(e) => setIdProv(e.target.value)} className={campo}>
              <option value="">Todos los proveedores</option>
              {proveedores.map((p) => (
                <option key={p.id_proveedor} value={p.id_proveedor}>
                  {p.razon_social}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs text-muted">
            Buscar
            <span className="relative">
              <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
              <input
                type="search"
                value={texto}
                onChange={(e) => setTexto(e.target.value)}
                placeholder="Número o proveedor"
                className={`${campo} w-full pl-8`}
              />
            </span>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-muted">Estado:</span>
          <button
            type="button"
            onClick={() => setEstado("")}
            aria-pressed={!estado}
            className={`h-8 rounded-full px-3 text-xs font-semibold ${!estado ? "bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900" : "border border-line hover:bg-hover"}`}
          >
            Todos ({filtradasSinEstado.length})
          </button>
          {estados.map(([e, n]) => (
            <button
              key={e}
              type="button"
              onClick={() => setEstado(estado === e ? "" : e)}
              aria-pressed={estado === e}
              className={`h-8 rounded-full px-3 text-xs font-semibold ${estado === e ? "bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900" : "border border-line hover:bg-hover"}`}
            >
              {e.charAt(0) + e.slice(1).toLowerCase()} ({n})
            </button>
          ))}
          {hayFiltros && (
            <button type="button" onClick={limpiar} className="ml-auto inline-flex items-center gap-1 text-xs text-muted hover:text-fg">
              <RotateCcw size={12} /> Limpiar filtros
            </button>
          )}
        </div>
      </section>

      {/* Resumen */}
      <div className="mt-4 flex flex-wrap items-baseline justify-between gap-2 px-1">
        <p className="text-sm text-muted">
          {cargando ? "Cargando…" : `${visibles.length} comprobante${visibles.length === 1 ? "" : "s"}`}
        </p>
        <p className="text-sm">
          Total <span className="font-bold tabular-nums">{money.format(total)}</span>
        </p>
      </div>
      {!cargando && filas.length >= TOPE && (
        <p className="mt-2 rounded-xl border border-line bg-panel px-3 py-2 text-xs">
          Se muestran los primeros {TOPE}. Acotá las fechas o elegí un proveedor para ver todo el período.
        </p>
      )}
      {error && <p className="mt-2 rounded-xl border border-fg px-3 py-2 text-sm">No se pudieron leer los comprobantes: {error}</p>}

      {/* Lista: tabla en compu, tarjetas en celular */}
      <div className="mt-3 hidden overflow-hidden rounded-2xl border border-line bg-panel md:block">
        <table className="w-full text-sm">
          <thead className="border-b border-line text-left text-xs uppercase tracking-wide text-muted">
            <tr>
              <th className="px-3 py-2 font-semibold">Fecha</th>
              <th className="px-3 py-2 font-semibold">Tipo</th>
              <th className="px-3 py-2 font-semibold">Número</th>
              <th className="px-3 py-2 font-semibold">Proveedor</th>
              <th className="px-3 py-2 text-right font-semibold">Total</th>
              <th className="px-3 py-2 font-semibold">Estado</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {visibles.map((f) => (
              <tr key={f.id_comprobante} className="border-b border-line last:border-0 hover:bg-hover">
                <td className="whitespace-nowrap px-3 py-2 tabular-nums">{fechaCorta(f.fecha_comprobante)}</td>
                <td className="whitespace-nowrap px-3 py-2">{labelTipoComprobante(f.tipo_comprobante ?? "")}</td>
                <td className="whitespace-nowrap px-3 py-2 tabular-nums">{f.numero_comprobante || "—"}</td>
                <td className="px-3 py-2">{f.proveedores?.razon_social ?? `#${f.id_proveedor}`}</td>
                <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">{money.format(Number(f.total_comprobante ?? 0))}</td>
                <td className="px-3 py-2">
                  <Estado e={f.estado} />
                </td>
                <td className="px-3 py-2 text-right">
                  <Link
                    href={`/panel/ingreso/revision/${f.id_comprobante}`}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-muted hover:text-fg"
                  >
                    Abrir <ArrowUpRight size={12} />
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!cargando && visibles.length === 0 && <p className="p-6 text-center text-sm text-muted">No hay comprobantes con esos filtros.</p>}
      </div>

      <ul className="mt-3 space-y-2 md:hidden">
        {visibles.map((f) => (
          <li key={f.id_comprobante}>
            <Link
              href={`/panel/ingreso/revision/${f.id_comprobante}`}
              className="block rounded-2xl border border-line bg-panel p-3 active:bg-hover touch-manipulation"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate font-semibold">{f.proveedores?.razon_social ?? `#${f.id_proveedor}`}</p>
                  <p className="text-xs text-muted">
                    {labelTipoComprobante(f.tipo_comprobante ?? "")} · {f.numero_comprobante || "s/n"} · {fechaCorta(f.fecha_comprobante)}
                  </p>
                </div>
                <p className="whitespace-nowrap font-bold tabular-nums">{money.format(Number(f.total_comprobante ?? 0))}</p>
              </div>
              <div className="mt-2">
                <Estado e={f.estado} />
              </div>
            </Link>
          </li>
        ))}
        {!cargando && visibles.length === 0 && <li className="p-6 text-center text-sm text-muted">No hay comprobantes con esos filtros.</li>}
      </ul>
    </div>
  );
}

function Estado({ e }: { e: string | null }) {
  const v = e ?? "SIN ESTADO";
  return (
    <span className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold ${TONO_ESTADO[v] ?? "border border-line"}`}>
      {v.charAt(0) + v.slice(1).toLowerCase()}
    </span>
  );
}
