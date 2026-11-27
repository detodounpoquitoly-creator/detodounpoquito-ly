"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { PawPrint, RotateCcw, Gift } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { registrarEvento } from "@/lib/crecimiento";

type Repo = { id_mascota: number; mascota: string; id_producto: number; producto: string; dias_restantes: number };
type Cuidado = { id_cuidado: number; titulo: string; fecha: string; cada_dias: number | null; id_producto: number | null; mascotas_cliente: { nombre: string } | null };
type Ultimo = { id_venta: number; items: { id_producto: number; cantidad: number }[] };
export type Item = { id_producto: number; cantidad: number };

// Arriba de la tienda, para el cliente logueado: alimento por terminarse, cuidados que tocan (pipeta, baño...),
// repetir el último pedido y premio disponible.
const DIA = 86_400_000;
const faltan = (c: Cuidado) => {
  const hoy = new Date(); hoy.setHours(12, 0, 0, 0);
  return Math.round((new Date(c.fecha + "T12:00").getTime() + (c.cada_dias ?? 0) * DIA - hoy.getTime()) / DIA);
};
const cuando = (d: number) => (d < 0 ? "vencido" : d === 0 ? "hoy" : d === 1 ? "mañana" : `en ${d} días`);
export default function ResumenCliente({ onAgregar, premioPct }: { onAgregar: (items: Item[]) => void; premioPct: number }) {
  const [repos, setRepos] = useState<Repo[] | null>(null);
  const [ultimo, setUltimo] = useState<Ultimo | null>(null);
  const [cuidados, setCuidados] = useState<Cuidado[]>([]);

  useEffect(() => {
    const sb = supabaseBrowser();
    sb.rpc("reposiciones").then(({ data }) => setRepos((data ?? []) as Repo[]), () => setRepos([]));
    // RLS permite a staff ver todos los cuidados; en la tienda solo debe verlos el dueño de la mascota.
    sb.auth.getUser().then(({ data: { user } }) => {
      if (!user) return;
      sb.from("cuidados_mascota").select("id_cuidado,titulo,fecha,cada_dias,id_producto,mascotas_cliente(nombre)")
        .eq("user_id", user.id)
        .then(({ data }) => setCuidados(((data ?? []) as unknown as Cuidado[]).filter((c) => { const f = faltan(c); return f <= 7 && f >= -7; })), () => {});
    });
    // RLS: solo trae los pedidos del cliente logueado.
    sb.from("ventas").select("id_venta,items_venta(id_producto,cantidad)").eq("canal", "WEB").neq("estado", "ANULADA")
      .order("id_venta", { ascending: false }).limit(1).maybeSingle()
      .then(({ data }) => {
        const d = data as { id_venta: number; items_venta: { id_producto: number; cantidad: number }[] } | null;
        if (d?.items_venta?.length) setUltimo({ id_venta: d.id_venta, items: d.items_venta.map((i) => ({ id_producto: i.id_producto, cantidad: Number(i.cantidad) })) });
      }, () => {});
  }, []);

  if (repos === null) return null;
  const proximas = repos.filter((r) => r.dias_restantes <= 7);
  const caja = "rounded-xl border border-line bg-panel p-3 text-sm";
  const boton = "rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-accent-fg";
  return (
    <div className="mb-4 grid gap-2 sm:grid-cols-2">
      {premioPct > 0 && (
        <div className={caja + " flex items-center gap-2 border-accent/40 sm:col-span-2"}>
          <Gift size={18} className="shrink-0 text-accent" />
          <p><b>¡Gracias por recomendarnos!</b> Tu próximo pedido tiene <b>{premioPct}% de descuento</b>. Se aplica solo al confirmar.</p>
        </div>
      )}
      {proximas.map((r) => (
        <div key={r.id_mascota} className={caja + " flex items-center justify-between gap-3"}>
          <p className="flex items-center gap-2"><PawPrint size={16} className="shrink-0 text-accent" />
            <span>{r.dias_restantes > 0 ? <>A <b>{r.mascota}</b> le quedan ~{r.dias_restantes} {r.dias_restantes === 1 ? "día" : "días"} de</> : <>A <b>{r.mascota}</b> se le está terminando</>} {r.producto}</span>
          </p>
          <button className={boton + " shrink-0"} onClick={() => { registrarEvento("click_reposicion", r.id_producto); onAgregar([{ id_producto: r.id_producto, cantidad: 1 }]); }}>Agregar</button>
        </div>
      ))}
      {cuidados.map((c) => (
        <div key={`c${c.id_cuidado}`} className={caja + " flex items-center justify-between gap-3"}>
          <p className="flex items-center gap-2"><PawPrint size={16} className="shrink-0 text-accent" />
            <span><b>{c.titulo}</b> de {c.mascotas_cliente?.nombre ?? "tu mascota"}: {cuando(faltan(c))}</span>
          </p>
          {c.id_producto
            ? <button className={boton + " shrink-0"} onClick={() => { registrarEvento("click_reposicion", c.id_producto); onAgregar([{ id_producto: c.id_producto!, cantidad: 1 }]); }}>Agregar</button>
            : <Link href="/mascotas" className="shrink-0 text-xs font-semibold text-accent hover:underline">Ver</Link>}
        </div>
      ))}
      {ultimo && (
        <div className={caja + " flex items-center justify-between gap-3"}>
          <p className="flex items-center gap-2"><RotateCcw size={16} className="shrink-0 text-accent" />Tu último pedido (#{ultimo.id_venta}, {ultimo.items.length} {ultimo.items.length === 1 ? "producto" : "productos"})</p>
          <button className={boton + " shrink-0"} onClick={() => { registrarEvento("repetir_pedido"); onAgregar(ultimo.items); }}>Repetir</button>
        </div>
      )}
      {repos.length === 0 && (
        <Link href="/mascotas" className={caja + " flex items-center gap-2 hover:bg-hover"}>
          <PawPrint size={16} className="shrink-0 text-accent" />
          <span>Cargá a tu mascota y te avisamos <b>antes de que se termine el alimento</b>.</span>
        </Link>
      )}
    </div>
  );
}
