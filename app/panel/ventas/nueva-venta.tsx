"use client";
import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2, Search, Minus, X } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";

export type Prod = { id_producto:number; codigo_interno:string; nombre:string; marca:string|null; es_fraccion:boolean; tipo_fraccion:string|null; stock_actual:number; precio_publico:number|null; precio_oferta:number|null; imagen_url?:string|null };
type Medio = { id_medio:number; nombre:string };
type Cliente = { id_cliente:number; nombre:string };
type Linea = { p:Prod; cantidad:string };

const money = (n:number) => n.toLocaleString("es-AR",{style:"currency",currency:"ARS",maximumFractionDigits:2});
const precioDe = (p:Prod) => Number(p.precio_oferta ?? p.precio_publico ?? 0);
// Sin acentos ni mayúsculas: "gaseosa" encuentra "Gaseosa", "cafe" encuentra "Café".
const norm = (s:string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const cantidadNum = (s:string) => Number(s.replace(",", ".")) || 0;
const campo = "rounded-lg border border-line bg-panel px-3 py-2.5 text-sm outline-none focus:border-accent";

export default function NuevaVenta({ productos, medios, clientes, agregarId }: { productos:Prod[]; medios:Medio[]; clientes:Cliente[]; agregarId?:number }) {
  const router = useRouter();
  const buscarRef = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState("");
  const [resaltado, setResaltado] = useState(0);
  // Precarga desde el asistente (?agregar=id): arranca con ese producto, cantidad 1.
  const [lineas, setLineas] = useState<Linea[]>(() => {
    const p = agregarId ? productos.find((x) => x.id_producto === agregarId) : undefined;
    return p ? [{ p, cantidad: "1" }] : [];
  });
  // Cliente: vacío = consumidor final. Se puede escribir para buscar entre los clientes cargados.
  const [cliente, setCliente] = useState<Cliente | null>(null);
  const [busqCliente, setBusqCliente] = useState("");
  const [abreClientes, setAbreClientes] = useState(false);
  const [medio, setMedio] = useState<number | null>(medios[0]?.id_medio ?? null);
  const [msg, setMsg] = useState<{ok:boolean;t:string}|null>(null);
  const [enviando, setEnviando] = useState(false);
  const [ultima, setUltima] = useState<number|null>(null);

  // Cada palabra debe aparecer en nombre, marca, código o fracción: "caja pollo" encuentra "Pollo en caja".
  const resultados = useMemo(() => {
    const palabras = norm(q).trim().split(/\s+/).filter(Boolean);
    if (!palabras.length) return [];
    return productos.filter((p) => {
      const texto = norm(`${p.nombre} ${p.marca ?? ""} ${p.codigo_interno} ${p.tipo_fraccion ?? ""}`);
      return palabras.every((w) => texto.includes(w));
    }).slice(0, 12);
  }, [q, productos]);

  const clientesFiltrados = useMemo(() => {
    const t = norm(busqCliente).trim();
    return clientes.filter((c) => !t || norm(c.nombre).includes(t)).slice(0, 8);
  }, [busqCliente, clientes]);

  const total = lineas.reduce((a, l) => a + precioDe(l.p) * cantidadNum(l.cantidad), 0);

  // Agregar un producto que ya está en la venta suma 1 (escanear o elegir dos veces no duplica la línea).
  function agregar(p:Prod) {
    setLineas((ls) => ls.some((l) => l.p.id_producto === p.id_producto)
      ? ls.map((l) => l.p.id_producto === p.id_producto ? { ...l, cantidad: String(cantidadNum(l.cantidad) + 1) } : l)
      : [...ls, { p, cantidad: "1" }]);
    setQ(""); setResaltado(0); setMsg(null);
    buscarRef.current?.focus();
  }
  function cambiarCantidad(id:number, nueva:string) {
    setLineas((ls) => ls.map((l) => l.p.id_producto === id ? { ...l, cantidad: nueva } : l));
  }
  function paso(l:Linea, delta:number) {
    const minimo = l.p.es_fraccion ? 0.1 : 1;
    const n = Math.max(minimo, Math.round((cantidadNum(l.cantidad) + delta) * 100) / 100);
    cambiarCantidad(l.p.id_producto, String(n));
  }

  // Teclado: ↑ ↓ eligen, Enter agrega (o agrega el código exacto si lo escribiste completo), Esc limpia.
  function teclaBuscar(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") { e.preventDefault(); setResaltado((r) => Math.min(r + 1, resultados.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setResaltado((r) => Math.max(r - 1, 0)); }
    else if (e.key === "Enter") {
      e.preventDefault();
      const exacto = productos.find((p) => p.codigo_interno.toLowerCase() === q.trim().toLowerCase());
      const elegido = exacto ?? resultados[resaltado];
      if (elegido) agregar(elegido);
    }
    else if (e.key === "Escape") { setQ(""); setResaltado(0); }
  }

  function elegirCliente(c:Cliente | null) {
    setCliente(c); setBusqCliente(""); setAbreClientes(false);
  }
  function teclaCliente(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter" && clientesFiltrados[0]) { e.preventDefault(); elegirCliente(clientesFiltrados[0]); }
    else if (e.key === "Escape") { e.preventDefault(); elegirCliente(null); }
  }

  function nuevaVenta() {
    setLineas([]); setCliente(null); setQ(""); setMsg(null); setUltima(null);
    buscarRef.current?.focus();
  }

  async function confirmar() {
    setMsg(null);
    const items = lineas.map((l) => ({ id_producto: l.p.id_producto, cantidad: cantidadNum(l.cantidad) }));
    if (!items.length) return setMsg({ ok:false, t:"Agregá al menos un producto." });
    if (items.some((i) => !(i.cantidad > 0))) return setMsg({ ok:false, t:"Revisá las cantidades." });
    setEnviando(true);
    const pagos = medio ? [{ id_medio: medio, monto: Math.round(total * 100) / 100 }] : [];
    const { data, error } = await supabaseBrowser().rpc("crear_venta", { p_id_cliente: cliente?.id_cliente ?? null, p_items: items, p_pagos: pagos });
    setEnviando(false);
    if (error) return setMsg({ ok:false, t:error.message });
    setMsg({ ok:true, t:`Venta #${data} registrada.` });
    setUltima(Number(data)); setLineas([]); setCliente(null); setResaltado(0);
    router.refresh();
    buscarRef.current?.focus();
  }

  // Ctrl+Enter confirma la venta desde cualquier campo.
  function teclaGeneral(e: React.KeyboardEvent<HTMLDivElement>) {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); if (!enviando) confirmar(); }
  }

  const enStock = (l:Linea) => cantidadNum(l.cantidad) <= Number(l.p.stock_actual);

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_380px]" onKeyDown={teclaGeneral}>
      <section className="min-w-0 space-y-4">
        <div className="relative">
          <Search size={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <input ref={buscarRef} autoFocus value={q} placeholder="Buscá por nombre, marca o código. ↑↓ para elegir, Enter para agregar"
            onChange={(e) => { setQ(e.target.value); setResaltado(0); }} onKeyDown={teclaBuscar}
            className={`${campo} w-full py-3 pl-10 text-base`} aria-label="Buscar producto" autoComplete="off" />
          {resultados.length > 0 && (
            <ul className="absolute z-20 mt-1 max-h-96 w-full overflow-auto rounded-xl border border-line bg-panel shadow-lg">
              {resultados.map((p, i) => (
                <li key={p.id_producto}>
                  <button onMouseDown={(e) => e.preventDefault()} onClick={() => agregar(p)} onMouseEnter={() => setResaltado(i)}
                    className={`flex min-h-11 w-full items-center justify-between gap-3 px-4 py-2.5 text-left text-sm ${i === resaltado ? "bg-hover" : ""}`}>
                    {/* Ly: el buscador de la venta muestra la imagen del producto, como Stock rápido. */}
                    <span className="grid size-10 shrink-0 place-items-center overflow-hidden rounded-md bg-hover">
                      {p.imagen_url ? <img src={p.imagen_url} alt="" className="size-full object-contain" /> : <span className="text-xs text-muted">—</span>}
                    </span>
                    <span className="min-w-0 flex-1 truncate">{p.nombre}{p.marca ? ` · ${p.marca}` : ""}{p.es_fraccion && <em className="ml-2 text-xs not-italic text-muted">por {p.tipo_fraccion ?? "medida"}</em>}</span>
                    <span className="shrink-0 text-right text-muted">
                      <span className="block font-semibold text-fg">{money(precioDe(p))}</span>
                      <span className={`block text-xs ${Number(p.stock_actual) <= 0 ? "text-accent" : ""}`}>stock {Number(p.stock_actual)}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {q.trim() && resultados.length === 0 && (
            <p className="absolute z-20 mt-1 w-full rounded-xl border border-line bg-panel p-4 text-sm text-muted shadow-lg">Ningún producto coincide con &quot;{q.trim()}&quot;.</p>
          )}
        </div>

        <div className="overflow-hidden rounded-xl border border-line bg-panel">
          {lineas.length === 0 && (
            <p className="px-4 py-12 text-center text-sm text-muted">Todavía no hay productos en la venta. Empezá a escribir arriba.</p>
          )}
          {lineas.map((l) => (
            <div key={l.p.id_producto} className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3 last:border-0">
              <span className="grid size-9 shrink-0 place-items-center overflow-hidden rounded-md bg-hover">
                {l.p.imagen_url ? <img src={l.p.imagen_url} alt="" className="size-full object-contain" /> : <span className="text-xs text-muted">—</span>}
              </span>
              <div className="min-w-0 flex-1 basis-48">
                <p className="truncate text-sm font-medium">{l.p.nombre}</p>
                <p className="text-xs text-muted">
                  {money(precioDe(l.p))}{l.p.es_fraccion ? ` por ${l.p.tipo_fraccion ?? "unidad de medida"}` : " c/u"}
                  {l.p.precio_oferta != null && " · oferta"}
                  {!enStock(l) && <span className="ml-2 text-accent">sin stock suficiente (quedará en negativo)</span>}
                </p>
              </div>
              <div className="flex items-center gap-1">
                <button aria-label="Restar" onClick={() => paso(l, -1)} className="grid size-11 place-items-center rounded-lg border border-line hover:bg-hover"><Minus size={16} /></button>
                <input inputMode="decimal" value={l.cantidad} onChange={(e) => cambiarCantidad(l.p.id_producto, e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); buscarRef.current?.focus(); } }}
                  className={`${campo} w-20 text-center`} aria-label="Cantidad" />
                <button aria-label="Sumar" onClick={() => paso(l, 1)} className="grid size-11 place-items-center rounded-lg border border-line hover:bg-hover"><Plus size={16} /></button>
              </div>
              <p className="w-28 text-right text-sm font-semibold">{money(precioDe(l.p) * cantidadNum(l.cantidad))}</p>
              <button aria-label="Quitar" onClick={() => setLineas((ls) => ls.filter((x) => x.p.id_producto !== l.p.id_producto))} className="grid size-11 place-items-center rounded-lg text-muted hover:bg-hover hover:text-accent"><Trash2 size={16} /></button>
            </div>
          ))}
        </div>
      </section>

      <aside className="h-fit space-y-4 rounded-xl border border-line bg-panel p-4 lg:sticky lg:top-4">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">Venta</h2>
          {lineas.length > 0 && <button onClick={() => setLineas([])} className="text-xs text-muted underline hover:text-accent">Vaciar</button>}
        </div>

        <div className="space-y-1">
          <label className="text-xs font-semibold text-muted" htmlFor="cliente">Cliente</label>
          <div className="relative">
            <input id="cliente" autoComplete="off" placeholder="Consumidor final (escribí para buscar)"
              value={abreClientes ? busqCliente : cliente?.nombre ?? ""}
              onFocus={() => { setAbreClientes(true); setBusqCliente(""); }}
              onChange={(e) => { setBusqCliente(e.target.value); setAbreClientes(true); }}
              onBlur={() => { setAbreClientes(false); setBusqCliente(""); }}
              onKeyDown={teclaCliente}
              className={`${campo} w-full pr-9`} />
            {cliente && !abreClientes && (
              <button aria-label="Volver a consumidor final" onMouseDown={(e) => e.preventDefault()} onClick={() => elegirCliente(null)}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted hover:text-accent"><X size={16} /></button>
            )}
            {abreClientes && (
              <ul className="absolute z-20 mt-1 max-h-64 w-full overflow-auto rounded-xl border border-line bg-panel shadow-lg">
                {(!busqCliente || "consumidor final".includes(norm(busqCliente))) && (
                  <li><button onMouseDown={(e) => e.preventDefault()} onClick={() => elegirCliente(null)} className="flex min-h-11 w-full items-center px-3 py-2 text-left text-sm hover:bg-hover">Consumidor final</button></li>
                )}
                {clientesFiltrados.map((c) => (
                  <li key={c.id_cliente}><button onMouseDown={(e) => e.preventDefault()} onClick={() => elegirCliente(c)} className="flex min-h-11 w-full items-center px-3 py-2 text-left text-sm hover:bg-hover">{c.nombre}</button></li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <div className="space-y-1">
          <p className="text-xs font-semibold text-muted">Medio de pago</p>
          <div className="grid grid-cols-2 gap-2">
            {medios.map((m) => (
              <button key={m.id_medio} aria-pressed={medio === m.id_medio} onClick={() => setMedio(m.id_medio)}
                className={`min-h-11 rounded-lg border px-3 py-2 text-sm font-medium ${medio === m.id_medio ? "border-accent bg-accent text-accent-fg" : "border-line hover:bg-hover"}`}>
                {m.nombre}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-baseline justify-between border-t border-line pt-3">
          <span className="text-muted">{lineas.length} {lineas.length === 1 ? "producto" : "productos"}</span>
          <span className="text-3xl font-bold">{money(total)}</span>
        </div>

        {msg && <p role="status" className={`text-sm ${msg.ok ? "text-fg" : "text-accent"}`}>{msg.t}</p>}
        {msg?.ok && ultima && (
          <div className="flex flex-wrap gap-2">
            <a href={`/ticket/${ultima}`} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center rounded-lg border border-line px-3 text-sm font-semibold hover:bg-hover">Imprimir ticket #{ultima}</a>
            <button onClick={nuevaVenta} className="inline-flex min-h-11 items-center rounded-lg border border-line px-3 text-sm font-semibold hover:bg-hover">Nueva venta</button>
          </div>
        )}

        <button onClick={confirmar} disabled={enviando || lineas.length === 0}
          className="flex min-h-14 w-full items-center justify-center gap-2 rounded-lg bg-accent text-base font-semibold text-accent-fg disabled:opacity-50">
          <Plus size={18} />{enviando ? "Registrando..." : "Confirmar venta"}
        </button>
        <p className="text-xs text-muted">Atajo: Ctrl + Enter confirma. Se puede vender sin stock: queda en negativo como aviso de reposición.</p>
      </aside>
    </div>
  );
}
