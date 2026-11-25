import { supabaseAdmin } from "@/lib/supabase/admin";
import { WA_NUMERO } from "@/lib/whatsapp";
import { json, opciones } from "@/lib/catalogo-cors";
import { SECCIONES_PANEL, seccionDe, nombreSeccion, keysTiendaActivas } from "@/lib/secciones-tienda";

export const OPTIONS = opciones;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function todo<T>(q: (a: number, b: number) => PromiseLike<{ data: T[] | null; error: unknown }>) {
  const out: T[] = [];
  for (let i = 0; ; i += 1000) {
    const r = await q(i, i + 999);
    if (r.error) throw r.error;
    out.push(...(r.data ?? []));
    if ((r.data ?? []).length < 1000) break;
  }
  return out;
}

// Catálogo vigente: 24 h desde que se creó y un solo dispositivo (el primero que lo abre lo queda usando).
export async function GET(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const device = (req.headers.get("x-device") ?? "").slice(0, 100);
  if (!UUID.test(token) || !device) return json({ error: "Catálogo inválido" }, 400);
  const sb = supabaseAdmin();
  const { data: c } = await sb.from("catalogos_envio").select("*").eq("id", token).maybeSingle();
  if (!c) return json({ error: "Catálogo inválido" }, 404);
  if (new Date(c.vence_en) < new Date()) return json({ error: "Este catálogo venció. Pedí uno nuevo por WhatsApp.", vencido: true }, 410);
  if (c.device_id && c.device_id !== device) return json({ error: "Este catálogo es personal y ya se abrió en otro dispositivo. Pedí uno nuevo por WhatsApp.", otro: true }, 403);
  if (!c.device_id) await sb.from("catalogos_envio").update({ device_id: device, abierto_en: new Date().toISOString() }).eq("id", token).is("device_id", null);

  type FilaCatalogo = {
    id_producto: number; nombre: string; marca: string | null; categoria: string | null; imagen_url: string | null;
    es_fraccion: boolean | null; tipo_fraccion: string | null; disponible: boolean | null; precio_publico: number | string | null; precio_oferta: number | string | null;
  };
  const prods = await todo<FilaCatalogo>((a, b) => sb.from("catalogo_web").select("*").order("categoria").order("nombre").order("id_producto").range(a, b));
  // catalogo_web (vista vieja) no expone `seccion`: se lee de productos y se cae a la regla por nombre.
  const seccionesProd = await todo<{ id_producto: number; seccion: string | null }>((a, b) => sb.from("productos").select("id_producto,seccion").order("id_producto").range(a, b));
  const seccionGuardada = new Map(seccionesProd.map((x) => [x.id_producto, (x.seccion ?? "").trim()]));
  // Secciones del panel de Ly (incluye Fraccionados y los grupos de Alimentos/Limpieza), no las viejas de la tienda.
  const seccionesCatalogo = [
    { key: "todas", nombre: "Todas", icono: "" },
    ...SECCIONES_PANEL.flatMap((s) => [
      { key: s.key, nombre: s.nombre, icono: s.icono },
      ...(s.subs ?? []).map((sub) => ({ key: sub.key, nombre: sub.nombre, icono: sub.icono })),
    ]),
  ];
  // Ly: el catálogo comparte las secciones que habilitó en el armador de la tienda.
  const { data: cfgSecciones } = await sb.from("configuracion").select("valor").eq("clave", "vistas_columnas_tienda").maybeSingle();
  let keysActivas: string[] | null = null;
  try { const j = JSON.parse(cfgSecciones?.valor ?? "null"); if (Array.isArray(j) && j.length) keysActivas = keysTiendaActivas(j.map((x: unknown) => typeof x === "string" ? x : (x as { key?: string })?.key).filter((k): k is string => typeof k === "string" && k.length > 0)); } catch { keysActivas = null; }
  const secciones = keysActivas
    ? seccionesCatalogo.filter((s) => keysActivas!.includes(s.key))
    : seccionesCatalogo;
  const normSec = (s: string) => s.toLowerCase().normalize("NFD").replace(/[^a-z0-9]/g, "");
  const aliasSec: Record<string, string> = { perro: "perros", gato: "gatos", cachorro: "cachorros", gatito: "gatitos", otros: "otros" };
  const keySeccion = (s: string) => {
    const n = normSec(s);
    const alias = aliasSec[n] ?? n;
    return seccionesCatalogo.find((x) => normSec(x.key) === alias || normSec(x.nombre) === alias)?.key ?? "";
  };
  let precio = new Map<number, number>();
  if (c.lista === "reventa") {
    const pr = await todo<{ id_producto: number; precio_reventa: number | string }>((a, b) => sb.from("precios").select("id_producto,precio_reventa").gt("precio_reventa", 0).order("id_producto").range(a, b));
    precio = new Map(pr.map((x) => [x.id_producto, Number(x.precio_reventa)]));
  }
  const productos = prods.flatMap((p) => {
    const base = c.lista === "reventa" ? precio.get(p.id_producto) : Number(p.precio_publico);
    if (!base || base <= 0) return [];
    const oferta = c.lista === "publico" && p.precio_oferta && Number(p.precio_oferta) < base ? Number(p.precio_oferta) : null;
    const guardada = seccionGuardada.get(p.id_producto);
    const seccion = keySeccion(guardada || nombreSeccion(seccionDe(p) ?? "") || "");
    return [{ id: p.id_producto, nombre: p.nombre, marca: p.marca, categoria: p.categoria, seccion, img: p.imagen_url, fraccion: !!p.es_fraccion, tipo: p.tipo_fraccion, disponible: p.disponible !== false, precio: oferta ?? base, antes: oferta ? base : null }];
  });
  const { data: medios } = await sb.from("medios_pago").select("id_medio,nombre").eq("activo", true).order("id_medio");
  return json({ secciones, titulo: c.titulo, texto: c.texto, lista: c.lista, vence_en: c.vence_en, wa: WA_NUMERO, medios: medios ?? [], productos });
}
