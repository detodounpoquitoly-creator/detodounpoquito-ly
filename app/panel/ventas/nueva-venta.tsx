"use client";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2, Search } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";

export type Prod = { id_producto:number; codigo_interno:string; nombre:string; marca:string|null; es_fraccion:boolean; tipo_fraccion:string|null; stock_actual:number; precio_publico:number|null; precio_oferta:number|null };
type Medio = { id_medio:number; nombre:string };
type Cliente = { id_cliente:number; nombre:string };
type Linea = { p:Prod; cantidad:string };
const money = (n:number) => n.toLocaleString("es-AR",{style:"currency",currency:"ARS",maximumFractionDigits:2});
const precioDe = (p:Prod) => Number(p.precio_oferta ?? p.precio_publico ?? 0);

export default function NuevaVenta({ productos, medios, clientes }: { productos:Prod[]; medios:Medio[]; clientes:Cliente[] }) {
  const router = useRouter();
  const [q, setQ] = useState(""); const [lineas, setLineas] = useState<Linea[]>([]);
  const [cliente, setCliente] = useState(""); const [medio, setMedio] = useState(medios[0]?.id_medio ? String(medios[0].id_medio) : "");
  const [msg, setMsg] = useState<{ok:boolean;t:string}|null>(null); const [enviando, setEnviando] = useState(false);
  const [ultima, setUltima] = useState<number|null>(null);

  const resultados = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return [];
    return productos.filter((p) => `${p.nombre} ${p.marca ?? ""} ${p.codigo_interno}`.toLowerCase().includes(t)).slice(0, 8);
  }, [q, productos]);

  const total = lineas.reduce((a, l) => a + precioDe(l.p) * (Number(l.cantidad.replace(",", ".")) || 0), 0);
  const agregar = (p:Prod) => { setLineas((ls) => ls.some((l) => l.p.id_producto === p.id_producto) ? ls : [...ls, { p, cantidad: "1" }]); setQ(""); };
  const setCant = (id:number, c:string) => setLineas((ls) => ls.map((l) => l.p.id_producto === id ? { ...l, cantidad: c } : l));

  async function confirmar() {
    setMsg(null);
    const items = lineas.map((l) => ({ id_producto: l.p.id_producto, cantidad: Number(l.cantidad.replace(",", ".")) }));
    if (items.some((i) => !(i.cantidad > 0))) return setMsg({ ok:false, t:"Revisá las cantidades." });
    setEnviando(true);
    const pagos = medio ? [{ id_medio: Number(medio), monto: Math.round(total * 100) / 100 }] : [];
    const { data, error } = await supabaseBrowser().rpc("crear_venta", { p_id_cliente: cliente ? Number(cliente) : null, p_items: items, p_pagos: pagos });
    setEnviando(false);
    if (error) return setMsg({ ok:false, t:error.message });
    setMsg({ ok:true, t:`Venta #${data} registrada.` }); setUltima(Number(data)); setLineas([]); router.refresh();
  }

  const campo = "rounded-lg border border-line bg-panel px-3 py-2.5 text-sm outline-none focus:border-accent";
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
      <section>
        <div className="relative">
          <Search size={16} className="absolute left-3 top-3.5 text-muted" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar producto por nombre, marca o código" className={`${campo} w-full pl-9`} />
          {resultados.length > 0 && (
            <ul className="absolute z-10 mt-1 w-full overflow-hidden rounded-xl border border-line bg-panel shadow-lg">
              {resultados.map((p) => (
                <li key={p.id_producto}>
                  <button onClick={() => agregar(p)} className="flex w-full items-center justify-between px-4 py-2.5 text-left text-sm hover:bg-hover">
                    <span>{p.nombre}{p.marca ? ` · ${p.marca}` : ""}{p.es_fraccion && <em className="ml-2 text-xs not-italic text-muted">fraccionado</em>}</span>
                    <span className="text-muted">{money(precioDe(p))} · stock {Number(p.stock_actual)}{Number(p.stock_actual) <= 0 && " ⚠"}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="mt-4 overflow-hidden rounded-xl border border-line bg-panel">
          {lineas.length === 0 && <p className="px-4 py-10 text-center text-sm text-muted">Buscá y agregá productos a la venta.</p>}
          {lineas.map((l) => (
            <div key={l.p.id_producto} className="flex items-center gap-3 border-b border-line px-4 py-3 last:border-0">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{l.p.nombre}</p>
                <p className="text-xs text-muted">{money(precioDe(l.p))}{l.p.es_fraccion ? ` por ${l.p.tipo_fraccion ?? "unidad de medida"}` : " c/u"}{l.p.precio_oferta != null && " · oferta"}</p>
              </div>
              <input inputMode="decimal" value={l.cantidad} onChange={(e) => setCant(l.p.id_producto, e.target.value)} className={`${campo} w-24 text-right`} aria-label="Cantidad" />
              <p className="w-28 text-right text-sm font-semibold">{money(precioDe(l.p) * (Number(l.cantidad.replace(",", ".")) || 0))}</p>
              <button aria-label="Quitar" onClick={() => setLineas((ls) => ls.filter((x) => x.p.id_producto !== l.p.id_producto))} className="text-muted hover:text-accent"><Trash2 size={16} /></button>
            </div>
          ))}
        </div>
      </section>
      <aside className="h-fit space-y-3 rounded-xl border border-line bg-panel p-4">
        <h2 className="font-semibold">Resumen</h2>
        <select value={cliente} onChange={(e) => setCliente(e.target.value)} className={`${campo} w-full`}>
          <option value="">Consumidor final</option>
          {clientes.map((c) => <option key={c.id_cliente} value={c.id_cliente}>{c.nombre}</option>)}
        </select>
        <select value={medio} onChange={(e) => setMedio(e.target.value)} className={`${campo} w-full`}>
          {medios.map((m) => <option key={m.id_medio} value={m.id_medio}>{m.nombre}</option>)}
        </select>
        <div className="flex items-baseline justify-between border-t border-line pt-3"><span className="text-muted">Total</span><span className="text-2xl font-bold">{money(total)}</span></div>
        {msg && <p className={`text-sm ${msg.ok ? "text-fg" : "text-accent"}`}>{msg.t}</p>}
        {msg?.ok && ultima && <a href={`/ticket/${ultima}`} target="_blank" rel="noreferrer" className="inline-block rounded-lg border border-line px-3 py-2 text-sm font-semibold hover:bg-hover">Imprimir ticket #{ultima}</a>}
        <button onClick={confirmar} disabled={enviando || lineas.length === 0} className="flex w-full items-center justify-center gap-2 rounded-lg bg-accent py-3 text-sm font-semibold text-accent-fg disabled:opacity-50"><Plus size={16} />{enviando ? "Registrando..." : "Confirmar venta"}</button>
        <p className="text-xs text-muted">El precio se valida en el servidor al confirmar. Se puede vender sin stock: queda en negativo como aviso de reposición.</p>
      </aside>
    </div>
  );
}
