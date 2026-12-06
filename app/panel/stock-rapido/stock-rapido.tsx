"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { supabaseBrowser } from "@/lib/supabase/client";
import { mensajeError } from "@/lib/mensaje-error";

const sb = supabaseBrowser();
type Item = { id_producto: number; nombre: string; codigo_interno: string | null; codigo_ean: string | null; imagen_url: string | null; stock_actual: number; stock_confirmado_at?: string | null };

const LIMITE = 60;
const INTERVALO_MS = 5000;
const btn = "grid size-12 place-items-center rounded-lg border border-line text-xl font-bold active:bg-hover disabled:opacity-40";

// Quita caracteres que rompen el filtro .or() de PostgREST.
const limpiar = (q: string) => q.replace(/[,()"*%]/g, " ").trim();

export default function StockRapido({ puedeEditar, puedeImagen }: { puedeEditar: boolean; puedeImagen: boolean }) {
  const [editarImg, setEditarImg] = useState<Item | null>(null);
  const [urlDraft, setUrlDraft] = useState("");
  const [q, setQ] = useState("");
  const [prov, setProv] = useState("");
  const [sinConfirmar, setSinConfirmar] = useState(false);
  const [soloBajo, setSoloBajo] = useState(false);
  const [resumen, setResumen] = useState({ sinConfirmar: 0, filas: 0, unidades: 0 });
  const [busyMasivo, setBusyMasivo] = useState<"" | "confirmar" | "aplicar">("");
  const [proveedores, setProveedores] = useState<{ id_proveedor: number; razon_social: string }[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [borrador, setBorrador] = useState<Record<number, string>>({});
  const [msg, setMsg] = useState("");
  const [cargando, setCargando] = useState(true);
  const qRef = useRef("");
  const provRef = useRef("");
  const sinConfirmarRef = useRef(false);
  const soloBajoRef = useRef(false);
  const guardando = useRef(new Set<number>());

  async function buscar(texto: string, proveedor: string, pendientes = sinConfirmar, bajo = soloBajo) {
    const t = limpiar(texto);
    let r;
    if (bajo) {
      let q = sb.from("v_stock_bajo")
        .select("id_producto,nombre,codigo_interno,codigo_ean,imagen_url,stock_actual")
        .order("nombre")
        .limit(LIMITE);
      if (t) q = q.or(`nombre.ilike.%${t}%,codigo_interno.ilike.%${t}%,codigo_ean.ilike.%${t}%`);
      r = await q;
    } else {
      // Filtro por proveedor: productos con alias cargado para ese proveedor (relación alias_producto_proveedor).
      const sel: string = proveedor
        ? "id_producto,nombre,codigo_interno,codigo_ean,imagen_url,stock_actual,stock_confirmado_at,alias_producto_proveedor!inner(id_proveedor)"
        : "id_producto,nombre,codigo_interno,codigo_ean,imagen_url,stock_actual,stock_confirmado_at";
      let sql = sb.from("productos")
        .select(sel)
        .eq("estado", "ACTIVO")
        .order("nombre")
        .limit(LIMITE);
      if (proveedor) sql = sql.eq("alias_producto_proveedor.id_proveedor", Number(proveedor));
      if (pendientes) sql = sql.is("stock_confirmado_at", null);
      if (t) sql = sql.or(`nombre.ilike.%${t}%,codigo_interno.ilike.%${t}%,codigo_ean.ilike.%${t}%`);
      r = await sql;
    }
    setCargando(false);
    if (r.error) return setMsg(mensajeError(r.error));
    // Mientras se guarda un producto, no pisar su valor con la lectura de fondo.
    setItems((prev) => {
      const datos = (r.data ?? []) as unknown as Item[];
      return datos.map((d) => {
        if (!guardando.current.has(d.id_producto)) return d;
        return prev.find((p) => p.id_producto === d.id_producto) ?? d;
      });
    });
  }

  // Lista de proveedores para el filtro (una sola vez).
  useEffect(() => {
    sb.from("proveedores").select("id_proveedor,razon_social").order("razon_social").then((r) => {
      if (!r.error) setProveedores((r.data ?? []) as { id_proveedor: number; razon_social: string }[]);
    });
    void cargarResumen();
  }, []);

  // Cantidades para el panel de pendientes (sin confirmar e ingresos en espera).
  async function cargarResumen() {
    const [sinConf, res] = await Promise.all([
      sb.from("productos").select("id_producto", { count: "exact", head: true }).is("stock_confirmado_at", null),
      sb.rpc("ingresos_pendientes_resumen"),
    ]);
    const d = (res.data ?? {}) as { filas?: number; unidades?: number };
    setResumen({ sinConfirmar: sinConf.count ?? 0, filas: Number(d.filas ?? 0), unidades: Number(d.unidades ?? 0) });
  }

  async function confirmarTodos() {
    setBusyMasivo("confirmar"); setMsg("");
    const r = await sb.rpc("confirmar_stock_masivo", { p_nota: "Confirmación masiva desde Stock rápido" });
    setBusyMasivo("");
    if (r.error) return setMsg(mensajeError(r.error));
    setMsg(`Confirmados ${r.data} productos (valor del sistema).`);
    await cargarResumen();
    await buscar(q, prov, sinConfirmar, soloBajo);
  }

  async function aplicarIngresos() {
    setBusyMasivo("aplicar"); setMsg("");
    const r = await sb.rpc("aplicar_ingresos_pendientes");
    setBusyMasivo("");
    if (r.error) return setMsg(mensajeError(r.error));
    setMsg(`Ingresos en espera aplicados: ${r.data}.`);
    await cargarResumen();
    await buscar(q, prov, sinConfirmar, soloBajo);
  }

  // Búsqueda con pausa al escribir, y al cambiar de proveedor o de filtro.
  useEffect(() => {
    qRef.current = q;
    provRef.current = prov;
    sinConfirmarRef.current = sinConfirmar;
    soloBajoRef.current = soloBajo;
    const t = setTimeout(() => buscar(q, prov, sinConfirmar, soloBajo), 250);
    return () => clearTimeout(t);
  }, [q, prov, sinConfirmar, soloBajo]);

  // Sincronización: relee la misma columna stock_actual que usa Productos y stock.
  useEffect(() => {
    const t = setInterval(() => {
      if (document.visibilityState === "visible") buscar(qRef.current, provRef.current, sinConfirmarRef.current, soloBajoRef.current);
    }, INTERVALO_MS);
    return () => clearInterval(t);
  }, []);

  // Guarda el stock absoluto con la misma RPC del conteo real (deja movimiento de stock).
  async function guardar(p: Item, nuevo: number) {
    if (!puedeEditar) return setMsg("No tenés permiso para cambiar stock.");
    if (!Number.isFinite(nuevo) || nuevo < 0) return setMsg(`${p.nombre}: el stock no puede ser negativo.`);
    if (nuevo === p.stock_actual) return;
    const anterior = p.stock_actual;
    guardando.current.add(p.id_producto);
    setItems((xs) => xs.map((x) => (x.id_producto === p.id_producto ? { ...x, stock_actual: nuevo } : x)));
    const r = await sb.rpc("confirmar_stock_real", { p_id_producto: p.id_producto, p_cantidad: nuevo, p_nota: "Stock rápido" });
    guardando.current.delete(p.id_producto);
    if (r.error) {
      setItems((xs) => xs.map((x) => (x.id_producto === p.id_producto ? { ...x, stock_actual: anterior } : x)));
      return setMsg(`${p.nombre}: ${mensajeError(r.error)}`);
    }
    setMsg(`${p.nombre}: ${anterior} → ${nuevo}`);
    // Al confirmar, la RPC marca stock_confirmado_at: se refleja para que desaparezca la marca.
    setItems((xs) => xs.map((x) => (x.id_producto === p.id_producto ? { ...x, stock_confirmado_at: new Date().toISOString() } : x)));
  }

  // Guarda solo imagen_url del producto; no toca stock ni otros campos.
  async function guardarImagen() {
    const p = editarImg;
    if (!p) return;
    if (!puedeImagen) return setMsg("No tenés permiso para cargar imágenes.");
    const url = urlDraft.trim();
    if (!/^https?:\/\/\S+$/i.test(url)) return setMsg("La URL tiene que empezar con http:// o https://");
    const r = await sb.from("productos").update({ imagen_url: url }).eq("id_producto", p.id_producto);
    if (r.error) return setMsg(`${p.nombre}: ${mensajeError(r.error)}`);
    setItems((xs) => xs.map((x) => (x.id_producto === p.id_producto ? { ...x, imagen_url: url } : x)));
    setEditarImg(null);
    setMsg(`Imagen cargada: ${p.nombre}`);
  }

  function ajustar(p: Item, delta: number) {
    guardar(p, p.stock_actual + delta);
  }

  function confirmarTexto(p: Item) {
    const v = borrador[p.id_producto];
    if (v === undefined) return;
    setBorrador((b) => { const c = { ...b }; delete c[p.id_producto]; return c; });
    const n = Number(v.replace(",", "."));
    if (v.trim() === "" || !Number.isFinite(n)) return setMsg(`${p.nombre}: ingresá un número válido.`);
    guardar(p, n);
  }

  return (
    <div className="space-y-4">
      <div className="sticky top-0 z-10 -mx-6 bg-panel px-6 py-3">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-xl font-semibold">Stock rápido</h1>
          <div className="flex flex-wrap gap-2">
            <a
              href="https://saphirus-walker-stocks.vercel.app"
              target="_blank"
              rel="noopener"
              className="rounded-lg border border-line bg-panel px-3 py-2 text-xs font-semibold hover:bg-hover"
            >
              Abrir catálogo Saphirus/Walker
            </a>
            <Link
              href="/panel/saphirus-stock"
              className="rounded-lg border border-line bg-panel px-3 py-2 text-xs font-semibold hover:bg-hover"
            >
              Cargar catálogo
            </Link>
            <Link
              href="/panel/saphirus-catalogo"
              className="rounded-lg bg-fg px-3 py-2 text-xs font-semibold text-panel hover:opacity-90"
            >
              Catálogo Stock
            </Link>
          </div>
        </div>
        <div className="flex gap-2">
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar por nombre o código"
            className="min-w-0 flex-1 rounded-lg border border-line bg-panel px-4 py-3 text-base"
            autoComplete="off"
          />
          <select
            value={prov}
            onChange={(e) => { setCargando(true); setProv(e.target.value); }}
            className="max-w-[45%] rounded-lg border border-line bg-panel px-2 py-3 text-sm"
            aria-label="Filtrar por proveedor"
          >
            <option value="">Todos los proveedores</option>
            {proveedores.map((p) => (
              <option key={p.id_proveedor} value={p.id_proveedor}>{p.razon_social}</option>
            ))}
          </select>
        </div>
        <label className="mt-2 flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={sinConfirmar}
            onChange={(e) => { setCargando(true); setSinConfirmar(e.target.checked); }}
          />
          Solo sin confirmar
        </label>
        <label className="mt-1 flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={soloBajo}
            onChange={(e) => { setCargando(true); setSoloBajo(e.target.checked); }}
          />
          Solo stock bajo (mínimo cargado)
        </label>
        {(resumen.sinConfirmar > 0 || resumen.filas > 0) && (
          <div className="mt-2 flex flex-wrap items-center gap-3 rounded-lg border border-line px-3 py-2 text-sm">
            <span>Sin confirmar: <b>{resumen.sinConfirmar}</b></span>
            <button
              type="button" onClick={confirmarTodos} disabled={!puedeEditar || busyMasivo !== "" || resumen.sinConfirmar === 0}
              className="rounded-lg border border-line px-3 py-1.5 text-xs font-semibold disabled:opacity-40"
            >
              {busyMasivo === "confirmar" ? "Confirmando…" : "Confirmar todos"}
            </button>
            <span className="ml-2">Ingresos en espera: <b>{resumen.filas}</b> ({resumen.unidades} u.)</span>
            <button
              type="button" onClick={aplicarIngresos} disabled={!puedeEditar || busyMasivo !== "" || resumen.filas === 0}
              className="rounded-lg border border-line px-3 py-1.5 text-xs font-semibold disabled:opacity-40"
            >
              {busyMasivo === "aplicar" ? "Aplicando…" : "Aplicar al stock"}
            </button>
          </div>
        )}
        {msg && <p className="mt-2 text-sm">{msg}</p>}
      </div>

      {cargando ? (
        <p className="text-sm opacity-70">Cargando…</p>
      ) : items.length === 0 ? (
        <p className="text-sm opacity-70">No hay productos para “{q}”.</p>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {items.map((p) => {
            const valor = borrador[p.id_producto] ?? String(p.stock_actual);
            return (
              <div key={p.id_producto} className="flex gap-3 rounded-xl border border-line bg-panel p-3">
                <div className="grid size-20 shrink-0 place-items-center overflow-hidden rounded-lg bg-hover">
                  {p.imagen_url ? (
                    <img src={p.imagen_url} alt="" className="size-full object-contain" />
                  ) : (
                    <button
                      type="button"
                      disabled={!puedeImagen}
                      onClick={() => { setUrlDraft(""); setEditarImg(p); }}
                      className="size-full p-1 text-center text-xs font-semibold opacity-80 hover:opacity-100 disabled:opacity-40"
                    >
                      Cargar URL imagen
                    </button>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{p.nombre}</p>
                  <p className="truncate text-xs text-muted">{p.codigo_interno ?? "—"}{p.codigo_ean ? ` · ${p.codigo_ean}` : ""}</p>
                  <p className="mt-1 text-xs text-muted">
                    Sistema: <span className="font-semibold">{p.stock_actual}</span>
                    {p.stock_confirmado_at === null && <span className="ml-2 rounded bg-hover px-1.5 py-0.5 text-[11px] font-semibold">sin confirmar</span>}
                  </p>
                  <div className="mt-2 flex items-center gap-2">
                    <button className={btn} disabled={!puedeEditar || p.stock_actual <= 0} onClick={() => ajustar(p, -1)} aria-label="Restar uno">−</button>
                    <input
                      inputMode="decimal"
                      className="h-12 w-20 rounded-lg border border-line bg-panel text-center text-lg font-bold"
                      value={valor}
                      disabled={!puedeEditar}
                      onChange={(e) => setBorrador((b) => ({ ...b, [p.id_producto]: e.target.value }))}
                      onBlur={() => confirmarTexto(p)}
                      onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
                      aria-label={`Stock de ${p.nombre}`}
                    />
                    <button className={btn} disabled={!puedeEditar} onClick={() => ajustar(p, 1)} aria-label="Sumar uno">+</button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {editarImg && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-label="Cargar URL de imagen">
          <div className="w-full max-w-md space-y-3 rounded-xl border border-line bg-panel p-4">
            <p className="font-semibold">Cargar URL imagen</p>
            <p className="truncate text-sm text-muted">{editarImg.nombre}</p>
            <input
              type="url"
              inputMode="url"
              value={urlDraft}
              onChange={(e) => setUrlDraft(e.target.value)}
              placeholder="https://…"
              className="w-full rounded-lg border border-line bg-panel px-3 py-3 text-base"
              autoFocus
            />
            {urlDraft.trim() && (
              <img src={urlDraft.trim()} alt="Vista previa" className="mx-auto h-32 w-32 rounded-lg object-contain" />
            )}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditarImg(null)} className="rounded-lg border border-line px-4 py-2 text-sm">Cancelar</button>
              <button type="button" onClick={guardarImagen} className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-fg">Guardar</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
