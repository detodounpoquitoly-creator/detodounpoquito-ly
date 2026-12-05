"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, PackageOpen, Scissors } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { mensajeError } from "@/lib/mensaje-error";
import LectorCodigo from "@/components/panel/lector-codigo";
import Dictado from "@/components/panel/dictado";

const sb = supabaseBrowser();

type Producto = {
  id_producto: number;
  nombre: string;
  codigo_interno: string | null;
  codigo_ean: string | null;
  imagen_url: string | null;
  stock_actual: number;
  es_fraccion: boolean;
  cantidad_fraccion: number | null;
  id_producto_padre: number | null;
  estado: string;
};

type Item = Producto & {
  precio: number | null;
  stock_padre: number | null;
  nombre_padre: string | null;
  fraccionable: boolean;
};

const LIMITE = 40;
const money = (n: number) =>
  `$${n.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// Quita caracteres que rompen el filtro .or() de PostgREST.
const limpiar = (q: string) => q.replace(/[,()"*%]/g, " ").trim();

const botonStock = "grid size-11 place-items-center rounded-lg border border-line text-xl font-bold hover:bg-hover active:bg-hover disabled:opacity-40";

export default function Deposito({ puedeEditar }: { puedeEditar: boolean }) {
  const [q, setQ] = useState("");
  const [items, setItems] = useState<Item[]>([]);
  const [cargando, setCargando] = useState(false);
  const [buscado, setBuscado] = useState(false);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  const [borradores, setBorradores] = useState<Record<number, string>>({});
  const [ocupado, setOcupado] = useState<number | null>(null);
  const guardando = useRef(new Set<number>());

  async function buscar(texto: string) {
    const t = limpiar(texto);
    setMsg("");
    setError("");
    if (!t) {
      setItems([]);
      setBuscado(false);
      setCargando(false);
      return;
    }
    setCargando(true);
    setBuscado(true);

    const { data, error: errBusq } = await sb
      .from("productos")
      .select("id_producto,nombre,codigo_interno,codigo_ean,imagen_url,stock_actual,es_fraccion,cantidad_fraccion,id_producto_padre,estado")
      .eq("estado", "ACTIVO")
      .or(`nombre.ilike.%${t}%,codigo_interno.ilike.%${t}%,codigo_ean.ilike.%${t}%`)
      .order("nombre")
      .limit(LIMITE);

    if (errBusq) {
      setCargando(false);
      setItems([]);
      return setError(mensajeError(errBusq));
    }

    const base = (data ?? []).map((p) => ({
      ...p,
      stock_actual: Number(p.stock_actual),
      cantidad_fraccion: p.cantidad_fraccion === null ? null : Number(p.cantidad_fraccion),
    })) as Producto[];

    const ids = base.map((p) => p.id_producto);
    const idsPadres = Array.from(
      new Set(base.map((p) => p.id_producto_padre).filter((x): x is number => x !== null)),
    );
    const candidatosPadre = base.filter((p) => p.id_producto_padre === null).map((p) => p.id_producto);

    const [precios, padres, hijos] = await Promise.all([
      ids.length
        ? sb.from("panel_productos").select("id_producto,precio_publico,precio_oferta").in("id_producto", ids)
        : Promise.resolve({ data: [] as { id_producto: number; precio_publico: number | null; precio_oferta: number | null }[] }),
      idsPadres.length
        ? sb.from("productos").select("id_producto,nombre,stock_actual").in("id_producto", idsPadres)
        : Promise.resolve({ data: [] as { id_producto: number; nombre: string; stock_actual: number }[] }),
      candidatosPadre.length
        ? sb.from("productos").select("id_producto_padre").in("id_producto_padre", candidatosPadre).limit(1000)
        : Promise.resolve({ data: [] as { id_producto_padre: number | null }[] }),
    ]);

    const mapaPrecio = new Map(
      (precios.data ?? []).map((p) => [p.id_producto, Number(p.precio_oferta ?? 0) > 0 ? Number(p.precio_oferta) : Number(p.precio_publico ?? 0)]),
    );
    const mapaPadre = new Map((padres.data ?? []).map((p) => [p.id_producto, p]));
    const conHijos = new Set((hijos.data ?? []).map((h) => h.id_producto_padre).filter(Boolean));

    setItems(
      base.map((p) => {
        const padre = p.id_producto_padre ? mapaPadre.get(p.id_producto_padre) : undefined;
        return {
          ...p,
          precio: mapaPrecio.get(p.id_producto) ?? null,
          stock_padre: padre ? Number(padre.stock_actual) : null,
          nombre_padre: padre?.nombre ?? null,
          fraccionable: p.id_producto_padre === null && (conHijos.has(p.id_producto) || (p.cantidad_fraccion ?? 0) > 0),
        };
      }),
    );
    setCargando(false);
  }

  // Búsqueda con pausa al escribir.
  useEffect(() => {
    const t = setTimeout(() => void buscar(q), 300);
    return () => clearTimeout(t);
  }, [q]);

  async function guardar(p: Item, nuevo: number) {
    if (!puedeEditar) return setError("No tenés permiso para cambiar stock.");
    if (!Number.isFinite(nuevo) || nuevo < 0) return setError(`${p.nombre}: el stock no puede ser negativo.`);
    if (nuevo === p.stock_actual) return;
    const anterior = p.stock_actual;
    guardando.current.add(p.id_producto);
    setItems((xs) => xs.map((x) => (x.id_producto === p.id_producto ? { ...x, stock_actual: nuevo } : x)));
    const r = await sb.rpc("confirmar_stock_real", {
      p_id_producto: p.id_producto,
      p_cantidad: nuevo,
      p_nota: "Depósito",
    });
    guardando.current.delete(p.id_producto);
    if (r.error) {
      setItems((xs) => xs.map((x) => (x.id_producto === p.id_producto ? { ...x, stock_actual: anterior } : x)));
      return setError(`${p.nombre}: ${mensajeError(r.error)}`);
    }
    setMsg(`${p.nombre}: ${anterior} → ${nuevo}`);
  }

  function confirmarTexto(p: Item) {
    const v = borradores[p.id_producto];
    if (v === undefined) return;
    setBorradores((b) => {
      const c = { ...b };
      delete c[p.id_producto];
      return c;
    });
    const n = Number(v.replace(",", "."));
    if (v.trim() === "" || !Number.isFinite(n)) return setError(`${p.nombre}: ingresá un número válido.`);
    void guardar(p, n);
  }

  async function restarParaFraccionar(p: Item) {
    if (!puedeEditar) return setError("No tenés permiso para cambiar stock.");
    const ok = window.confirm(
      `¿Restar 1 de "${p.nombre}" para fraccionar?\n\nStock actual: ${p.stock_actual}. Va a quedar en ${p.stock_actual - 1}.`,
    );
    if (!ok) return;
    setOcupado(p.id_producto);
    setMsg("");
    setError("");
    const anterior = p.stock_actual;
    const r = await sb.rpc("restar_para_fraccionar", {
      p_id_producto: p.id_producto,
      p_cantidad: 1,
      p_nota: "Depósito",
    });
    setOcupado(null);
    if (r.error) return setError(`${p.nombre}: ${mensajeError(r.error)}`);
    const nuevo = Number(r.data);
    setItems((xs) => xs.map((x) => (x.id_producto === p.id_producto ? { ...x, stock_actual: nuevo } : x)));
    setMsg(`${p.nombre}: ${anterior} → ${nuevo} (1 unidad para fraccionar).`);
  }

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col px-4 py-4 sm:px-6">
      <header className="flex items-center justify-between">
        <Link href="/tablero" className="flex items-center gap-2 text-sm text-muted hover:text-fg">
          <ArrowLeft size={16} /> Tablero
        </Link>
        <span className="text-[11px] font-semibold uppercase tracking-[0.22em] text-muted">Depósito</span>
      </header>

      <h1 className="mt-3 text-2xl font-bold">Depósito</h1>
      <p className="mt-1 text-sm text-muted">
        Buscá por nombre o código, controlá el stock o restá una unidad para fraccionar.
      </p>

      <div className="mt-4 flex gap-2">
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Buscar producto, código o EAN…"
          autoComplete="off"
          enterKeyHint="search"
          className="min-w-0 flex-1 rounded-xl border border-line bg-panel px-4 py-3 text-base"
        />
        <LectorCodigo
          soloCamara
          onLeer={(codigo) => {
            setQ(codigo);
            void buscar(codigo);
          }}
        />
        <Dictado
          etiqueta="Voz"
          onTexto={(texto) => {
            setQ(texto);
            void buscar(texto);
          }}
        />
      </div>

      {!puedeEditar && (
        <p className="mt-3 rounded-xl border border-line bg-panel px-3 py-2 text-xs text-muted">
          Podés buscar y consultar. Para cambiar stock hace falta el permiso de Ingreso.
        </p>
      )}

      {(msg || error) && (
        <p className={`mt-3 rounded-xl border border-line px-3 py-2 text-sm ${error ? "font-semibold" : "text-muted"}`}>
          {error || msg}
        </p>
      )}

      <main className="mt-4 flex-1">
        {cargando ? (
          <p className="text-sm text-muted">Buscando…</p>
        ) : !buscado ? (
          <div className="rounded-2xl border border-dashed border-line px-4 py-10 text-center">
            <PackageOpen size={28} className="mx-auto text-muted" />
            <p className="mt-2 text-sm text-muted">Escribí un nombre o código, o usá la cámara o el dictado.</p>
          </div>
        ) : items.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-line px-4 py-8 text-center text-sm text-muted">
            No hay productos activos para “{q}”.
          </p>
        ) : (
          <ul className="space-y-3">
            {items.map((p) => {
              const esHijo = p.id_producto_padre !== null;
              const stockVisible = esHijo ? p.stock_padre ?? 0 : p.stock_actual;
              const valor = borradores[p.id_producto] ?? String(stockVisible);
              return (
                <li key={p.id_producto} className="rounded-2xl border border-line bg-panel p-3">
                  <div className="flex gap-3">
                    <div className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-xl bg-hover">
                      {p.imagen_url ? (
                        <img src={p.imagen_url} alt="" className="size-full object-contain" />
                      ) : (
                        <PackageOpen size={22} className="text-muted" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold leading-tight">{p.nombre}</p>
                      <p className="mt-0.5 truncate text-xs text-muted">
                        {p.codigo_interno ?? "sin código"}
                        {p.codigo_ean ? ` · EAN ${p.codigo_ean}` : ""}
                      </p>
                      <p className="mt-1 text-sm">
                        Stock: <b className="tabular-nums">{stockVisible}</b>
                        {p.precio != null && p.precio > 0 && <span className="ml-3 text-muted">{money(p.precio)}</span>}
                      </p>
                      {esHijo && (
                        <p className="text-xs text-muted">Fraccionado de {p.nombre_padre ?? "su producto padre"}.</p>
                      )}
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    {esHijo ? (
                      <span className="rounded-lg border border-line px-3 py-2 text-xs text-muted">
                        El stock se maneja en el producto padre
                      </span>
                    ) : (
                      <>
                        <button
                          type="button"
                          className={botonStock}
                          disabled={!puedeEditar || p.stock_actual <= 0}
                          onClick={() => void guardar(p, p.stock_actual - 1)}
                          aria-label={`Restar uno a ${p.nombre}`}
                        >
                          −
                        </button>
                        <input
                          inputMode="decimal"
                          value={valor}
                          disabled={!puedeEditar}
                          onChange={(e) => setBorradores((b) => ({ ...b, [p.id_producto]: e.target.value }))}
                          onBlur={() => confirmarTexto(p)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                          }}
                          className="h-11 w-20 rounded-lg border border-line bg-panel text-center text-base font-bold"
                          aria-label={`Stock de ${p.nombre}`}
                        />
                        <button
                          type="button"
                          className={botonStock}
                          disabled={!puedeEditar}
                          onClick={() => void guardar(p, p.stock_actual + 1)}
                          aria-label={`Sumar uno a ${p.nombre}`}
                        >
                          +
                        </button>
                      </>
                    )}

                    {p.fraccionable && !esHijo && (
                      <button
                        type="button"
                        disabled={!puedeEditar || ocupado === p.id_producto || p.stock_actual < 1}
                        onClick={() => void restarParaFraccionar(p)}
                        className="ml-auto flex h-11 items-center gap-2 rounded-lg border border-line bg-panel px-3 text-sm font-semibold hover:bg-hover active:bg-hover disabled:opacity-40"
                      >
                        <Scissors size={16} />
                        {ocupado === p.id_producto ? "Restando…" : "Restar 1 para fraccionar"}
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </main>

      <p className="mt-4 text-center text-xs text-muted">
        Cada cambio de stock queda registrado con tu usuario.
      </p>
    </div>
  );
}
