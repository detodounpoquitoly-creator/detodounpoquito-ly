import Link from "next/link";
import { usuarioActual } from "@/lib/supabase/server";
import { guardarConfigCrecimiento } from "./acciones";

const money = (n: number) => Number(n).toLocaleString("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 });
const fecha = (s: string) => new Date(s.length === 10 ? s + "T12:00" : s).toLocaleDateString("es-AR", { day: "numeric", month: "short" });
const PERIODOS = [7, 30, 90];
const campo = "mt-1 w-full rounded-lg border border-line bg-transparent px-3 py-2";

// Teléfono argentino a formato wa.me (54 9 + área + número). Si no se puede, sin link.
function waCliente(tel: string | null, texto: string) {
  let d = (tel ?? "").replace(/\D/g, "").replace(/^0/, "");
  if (d.length < 8) return null;
  if (!d.startsWith("54")) d = "549" + d.replace(/^(\d{2,4})15/, "$1");
  return `https://wa.me/${d}?text=${encodeURIComponent(texto)}`;
}

type Metricas = {
  eventos: Record<string, number>; referidos_nuevos: number; referidos_que_pagaron: number; ventas_referidos: number;
  descuentos_dados: number; premios_disponibles: number; clientes_con_compra: number; clientes_que_repiten: number;
  mascotas: number; clientes_con_mascota: number;
};
type Referido = { id_referido: number; creado_en: string; codigo: string; referidor: string; referido: string; id_venta_referido: number | null;
  estado_venta: string | null; descuento_referido: number; premio_estado: string; id_venta_premio: number | null; descuento_premio: number };
type Repo = { id_mascota: number; mascota: string; producto: string; fecha_estimada: string; dias_restantes: number; cliente: string | null; telefono: string | null };

function Dato({ titulo, valor, detalle }: { titulo: string; valor: string | number; detalle?: string }) {
  return (
    <div className="rounded-xl border border-line bg-panel p-4">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted">{titulo}</p>
      <p className="mt-1 text-2xl font-bold tabular-nums">{valor}</p>
      {detalle && <p className="mt-0.5 text-xs text-muted">{detalle}</p>}
    </div>
  );
}

export default async function Crecimiento({ searchParams }: { searchParams: Promise<{ dias?: string; ok?: string; error?: string }> }) {
  const { dias: d, ok, error } = await searchParams;
  const dias = PERIODOS.includes(Number(d)) ? Number(d) : 30;
  const { sb } = await usuarioActual();
  const [m, refs, repos, conf] = await Promise.all([
    sb.rpc("metricas_crecimiento", { p_dias: dias }),
    sb.rpc("lista_referidos"),
    sb.rpc("reposiciones", { p_todas: true }),
    sb.from("configuracion").select("clave,valor").in("clave", ["referido_pct", "reposicion_dias_aviso"]),
  ]);
  const v = Object.fromEntries((conf.data ?? []).map((r) => [r.clave, r.valor ?? ""]));
  const falta = m.error || refs.error || repos.error;
  const met = (m.data ?? null) as Metricas | null;
  const ev = met?.eventos ?? {};
  const compartidos = (ev.compartir_compra ?? 0) + (ev.compartir_oferta ?? 0) + (ev.compartir_codigo ?? 0);
  const referidos = (refs.data ?? []) as Referido[];
  const proximas = ((repos.data ?? []) as Repo[]).filter((r) => r.dias_restantes <= 7);
  const tasaRecompra = met && met.clientes_con_compra ? Math.round((met.clientes_que_repiten / met.clientes_con_compra) * 100) : 0;
  // Coeficiente aproximado: clientes nuevos que llegaron recomendados y pagaron, por cada cliente que compró en el período.
  const k = met && met.clientes_con_compra ? met.referidos_que_pagaron / met.clientes_con_compra : 0;

  return (
    <div className="max-w-5xl space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Recomendaciones</h1>
          <p className="mt-1 text-sm text-muted">Cuánto se comparte la tienda, cuántos clientes llegan recomendados y cuántos vuelven a comprar.</p>
        </div>
        <div className="flex gap-1 rounded-lg border border-line p-1 text-sm">
          {PERIODOS.map((p) => (
            <Link key={p} href={`/panel/crecimiento?dias=${p}`} className={`rounded-md px-3 py-1 ${p === dias ? "bg-accent text-accent-fg" : "hover:bg-hover"}`}>{p} días</Link>
          ))}
        </div>
      </div>
      {ok && <p className="rounded-lg bg-neutral-100 px-4 py-2 text-sm text-neutral-900">{ok}</p>}
      {error && <p className="rounded-lg bg-neutral-100 px-4 py-2 text-sm text-neutral-900">{error}</p>}
      {falta && <p className="rounded-lg bg-neutral-100 px-4 py-2 text-sm text-neutral-900">Falta aplicar la migración 20261025_crecimiento_organico.sql en Supabase ({falta.message}).</p>}

      {met && (
        <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Dato titulo="Veces compartido" valor={compartidos} detalle={`${ev.compartir_compra ?? 0} después de comprar · ${ev.compartir_oferta ?? 0} ofertas · ${ev.compartir_codigo ?? 0} código`} />
          <Dato titulo="Visitas por links" valor={ev.visita_ref ?? 0} detalle="Entraron con el link de un cliente" />
          <Dato titulo="Clientes recomendados" valor={met.referidos_nuevos} detalle={`${met.referidos_que_pagaron} ya pagaron su primer pedido`} />
          <Dato titulo="Ventas por recomendación" valor={money(met.ventas_referidos)} detalle={`Descuentos dados: ${money(met.descuentos_dados)}`} />
          <Dato titulo="Clientes que repiten" valor={`${tasaRecompra}%`} detalle={`${met.clientes_que_repiten} de ${met.clientes_con_compra} con compra en el período`} />
          <Dato titulo="Repetir pedido" valor={ev.repetir_pedido ?? 0} detalle="Veces que usaron el botón" />
          <Dato titulo="Avisos de reposición" valor={ev.aviso_reposicion ?? 0} detalle={`${ev.click_reposicion ?? 0} veces lo agregaron al carrito`} />
          <Dato titulo="Mascotas cargadas" valor={met.mascotas} detalle={`De ${met.clientes_con_mascota} clientes`} />
          <div className="col-span-2 rounded-xl border border-line bg-panel p-4 text-sm md:col-span-4">
            <p><b>Coeficiente de recomendación (K):</b> {k.toFixed(2)} clientes nuevos por cada cliente que compró en el período.
              {" "}En un comercio de barrio lo esperable es entre 0,1 y 0,3 por año; arriba de 0,3 es muy bueno.</p>
            {met.premios_disponibles > 0 && <p className="mt-1 text-muted">{met.premios_disponibles} {met.premios_disponibles === 1 ? "premio" : "premios"} por recomendar sin usar todavía.</p>}
          </div>
        </section>
      )}

      <section>
        <h2 className="mb-2 text-lg font-bold">Alimento por terminarse (próximos 7 días)</h2>
        <p className="mb-3 text-sm text-muted">El aviso al celular sale solo todos los días a las 10. Si el cliente no activó los avisos, escribile por WhatsApp.</p>
        {proximas.length === 0 ? <p className="text-sm text-muted">Nadie por ahora.</p> : (
          <div className="overflow-x-auto rounded-xl border border-line bg-panel">
            <table className="w-full text-sm">
              <thead className="text-left text-muted"><tr><th className="p-2">Cliente</th><th className="p-2">Mascota</th><th className="p-2">Alimento</th><th className="p-2">Se termina</th><th className="p-2" /></tr></thead>
              <tbody>
                {proximas.map((r) => {
                  const wa = waCliente(r.telefono, `¡Hola ${r.cliente ?? ""}! Te escribimos de De Todo Un Poquito 🐾 A ${r.mascota} se le está por terminar ${r.producto}. ¿Te lo preparamos?`);
                  return (
                    <tr key={r.id_mascota} className="border-t border-line">
                      <td className="p-2">{r.cliente ?? "—"}</td>
                      <td className="p-2">{r.mascota}</td>
                      <td className="p-2">{r.producto}</td>
                      <td className={`p-2 ${r.dias_restantes <= 0 ? "font-semibold text-accent" : ""}`}>{fecha(r.fecha_estimada)}{r.dias_restantes <= 0 ? " (ya)" : ` (${r.dias_restantes} d)`}</td>
                      <td className="p-2 text-right">{wa ? <a href={wa} target="_blank" rel="noopener noreferrer" className="rounded-md bg-[#25D366] px-3 py-1 text-xs font-semibold text-white">WhatsApp</a> : <span className="text-xs text-muted">Sin teléfono</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section>
        <h2 className="mb-2 text-lg font-bold">Quién recomendó a quién</h2>
        {referidos.length === 0 ? <p className="text-sm text-muted">Todavía no hay recomendaciones.</p> : (
          <div className="overflow-x-auto rounded-xl border border-line bg-panel">
            <table className="w-full text-sm">
              <thead className="text-left text-muted"><tr><th className="p-2">Fecha</th><th className="p-2">Recomendó</th><th className="p-2">Cliente nuevo</th><th className="p-2">Primer pedido</th><th className="p-2">Premio</th></tr></thead>
              <tbody>
                {referidos.map((r) => (
                  <tr key={r.id_referido} className="border-t border-line">
                    <td className="p-2">{fecha(r.creado_en)}</td>
                    <td className="p-2">{r.referidor} <span className="font-mono text-xs text-muted">{r.codigo}</span></td>
                    <td className="p-2">{r.referido}</td>
                    <td className="p-2">
                      {r.id_venta_referido ? <Link href={`/ticket/${r.id_venta_referido}`} target="_blank" className="underline">#{r.id_venta_referido}</Link> : "—"}
                      <span className="text-muted"> {r.estado_venta?.toLowerCase()} · −{money(r.descuento_referido)}</span>
                    </td>
                    <td className="p-2">
                      {r.premio_estado === "USADO"
                        ? <>Usado en <Link href={`/ticket/${r.id_venta_premio}`} target="_blank" className="underline">#{r.id_venta_premio}</Link> (−{money(r.descuento_premio)})</>
                        : r.premio_estado === "DISPONIBLE" ? "Disponible" : "Espera el pago del amigo"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="max-w-xl">
        <h2 className="mb-2 text-lg font-bold">Configuración</h2>
        <form action={guardarConfigCrecimiento} className="grid gap-4 rounded-xl border border-line bg-panel p-4 sm:grid-cols-2">
          <label className="block text-sm font-semibold">Descuento por recomendación (%)
            <span className="block text-xs font-normal text-muted">Para el amigo en su primer pedido y para quien lo recomendó en el siguiente. 0 lo apaga.</span>
            <input name="referido_pct" inputMode="decimal" defaultValue={v.referido_pct ?? "10"} className={campo} />
          </label>
          <label className="block text-sm font-semibold">Aviso del alimento (días antes)
            <span className="block text-xs font-normal text-muted">El aviso al celular sale cuando falta esta cantidad de días.</span>
            <input name="reposicion_dias_aviso" inputMode="numeric" defaultValue={v.reposicion_dias_aviso ?? "3"} className={campo} />
          </label>
          <button className="rounded-lg bg-accent px-4 py-2 font-semibold text-accent-fg sm:col-span-2">Guardar</button>
        </form>
      </section>
    </div>
  );
}
