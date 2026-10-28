"use client";
// Recomendaciones y medición del lado de la tienda: código de referido que llega por link (?ref=), links para
// compartir por WhatsApp y registro de eventos. El descuento lo decide siempre la base (crear_pedido).
import { useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { SITIO } from "@/lib/whatsapp";

export const CARRITO_KEY = "dtup-carrito";
const REF_KEY = "dtup-ref";

export type Evento = "compartir_compra" | "compartir_oferta" | "compartir_codigo" | "visita_ref" | "repetir_pedido" | "click_reposicion";

// No frena nada si falla: la medición es secundaria.
export function registrarEvento(tipo: Evento, id_producto?: number | null, codigo?: string | null) {
  supabaseBrowser().rpc("registrar_evento", { p_tipo: tipo, p_id_producto: id_producto ?? null, p_codigo: codigo ?? null })
    .then(() => {}, () => {});
}

export function leerRef(): string | null {
  try { return localStorage.getItem(REF_KEY); } catch { return null; }
}

// Guarda el código que vino en el link (una vez por código) y cuenta la visita.
export function capturarRef(codigo: string | null) {
  const c = (codigo ?? "").trim().toUpperCase().slice(0, 20);
  if (!/^[A-Z0-9]{3,20}$/.test(c)) return;
  try {
    if (localStorage.getItem(REF_KEY) === c) return;
    localStorage.setItem(REF_KEY, c);
  } catch {}
  registrarEvento("visita_ref", null, c);
}

// Suma productos al carrito guardado (lo usan "Repetir pedido" y los recordatorios desde otras páginas).
export function sumarAlCarrito(items: { id_producto: number; cantidad: number }[]) {
  try {
    const cart: Record<number, string> = JSON.parse(localStorage.getItem(CARRITO_KEY) || "{}");
    for (const i of items) cart[i.id_producto] = String(Number(cart[i.id_producto] || 0) + Number(i.cantidad));
    localStorage.setItem(CARRITO_KEY, JSON.stringify(cart));
  } catch {}
}

// Código propio y % de descuento por recomendación. Se piden una sola vez por página aunque haya varios botones.
let codigoPromesa: Promise<string | null> | null = null;
let pctPromesa: Promise<number> | null = null;
function pedirCodigo() {
  codigoPromesa ??= (async () => {
    const sb = supabaseBrowser();
    const { data: { user } } = await sb.auth.getUser();
    if (!user) return null;
    const { data } = await sb.rpc("mi_codigo_referido");
    return (data as string | null) ?? null;
  })().catch(() => null);
  return codigoPromesa;
}
function pedirPct() {
  pctPromesa ??= (async () => {
    const { data } = await supabaseBrowser().from("configuracion").select("valor").eq("clave", "referido_pct").maybeSingle();
    return Number(data?.valor ?? 0) || 0;
  })().catch(() => 0);
  return pctPromesa;
}

export function useReferido() {
  const [codigo, setCodigo] = useState<string | null>(null);
  const [pct, setPct] = useState(0);
  useEffect(() => {
    let vivo = true;
    pedirCodigo().then((c) => { if (vivo) setCodigo(c); });
    pedirPct().then((p) => { if (vivo) setPct(p); });
    return () => { vivo = false; };
  }, []);
  return { codigo, pct };
}

export const linkTienda = (params: Record<string, string | number | null | undefined> = {}) => {
  const q = Object.entries(params).filter(([, v]) => v != null && v !== "").map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`).join("&");
  return `${SITIO}/${q ? `?${q}` : ""}`;
};
export const waCompartir = (texto: string) => `https://wa.me/?text=${encodeURIComponent(texto)}`;

export const textoRecomendacion = (codigo: string | null, pct: number) =>
  `¡Hola! 🐾 Le compro a *De Todo Un Poquito* el alimento y las cosas de mi mascota y me re conviene.` +
  (codigo && pct > 0 ? ` Entrá con mi link y tenés ${pct}% de descuento en tu primer pedido 👉 ${linkTienda({ ref: codigo })}` : ` Mirá la tienda 👉 ${linkTienda()}`);

export const textoOferta = (nombre: string, precio: string, id_producto: number, codigo: string | null) =>
  `🐾 Mirá esta oferta en *De Todo Un Poquito*: ${nombre} a ${precio} 👉 ${linkTienda({ p: id_producto, ref: codigo })}`;
