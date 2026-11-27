// Herramientas fijas del asistente (tool calling). El modelo elige una, el servidor la ejecuta con la
// sesión del usuario (RLS) y el modelo redacta con datos reales. Ninguna escribe: preparar_venta solo
// propone y el administrador confirma en el chat.

import { buscarAyuda, fragmentosAyuda } from "@/lib/asistente-ayuda";

type Resp ={ data: unknown; error: { message: string } | null };
type Q = {
  select: (c: string) => Q; eq: (c: string, v: unknown) => Q; ilike: (c: string, v: string) => Q;
  order: (c: string, o?: { ascending?: boolean }) => Q; limit: (n: number) => Q;
  maybeSingle: () => Promise<Resp>; then: Promise<Resp>["then"];
};
export type Cliente = { from: (t: string) => Q };

export type Enlace = { href: string; label: string };
export type Propuesta = { tipo: "venta"; id_producto: number; nombre: string; cantidad: number };

export const HERRAMIENTAS = [
  {
    type: "function",
    function: {
      name: "buscar_producto",
      description: "Busca productos activos por nombre y devuelve stock actual y precio de venta.",
      parameters: { type: "object", properties: { texto: { type: "string", description: "Parte del nombre del producto" } }, required: ["texto"] },
    },
  },
  {
    type: "function",
    function: {
      name: "stock_bajo",
      description: "Lista los productos con stock bajo o agotado.",
      parameters: { type: "object", properties: {} },
    },
  },
  {
    type: "function",
    function: {
      name: "saldo_proveedor",
      description: "Devuelve cuánto se le debe a un proveedor (deuda) buscándolo por razón social.",
      parameters: { type: "object", properties: { nombre: { type: "string", description: "Parte de la razón social" } }, required: ["nombre"] },
    },
  },
  {
    type: "function",
    function: {
      name: "preparar_venta",
      description: "Prepara (NO registra) una venta de un producto. El administrador la confirma después en el chat.",
      parameters: {
        type: "object",
        properties: { producto: { type: "string" }, cantidad: { type: "number", description: "Unidades; 1 si no se aclara" } },
        required: ["producto"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "consultar_ayuda",
      description: "Busca en la ayuda del panel cómo se hace algo (pasos, permisos, pantallas). Usala para preguntas de 'cómo hago…'.",
      parameters: { type: "object", properties: { tema: { type: "string", description: "Qué quiere saber, con palabras clave" } }, required: ["tema"] },
    },
  },
] as const;

export type Quien = { rol: string | null; permisos: string[] };
// Permiso que exige cada herramienta (las demás son para cualquier persona del staff).
const REQUIERE: Record<string, string> = { preparar_venta: "ventas", saldo_proveedor: "proveedores" };
const habilitada = (n: string, q: Quien) => q.rol === "administrador" || !REQUIERE[n] || (q.rol === "vendedor" && q.permisos.includes(REQUIERE[n]));
export const herramientasPara = (q: Quien) => HERRAMIENTAS.filter((h) => habilitada(h.function.name, q));

const limpiar = (s: unknown) => String(s ?? "").replace(/[%,()"*]/g, " ").trim().slice(0, 80);

// Cada palabra tiene que estar en el nombre, en cualquier orden: "exclnt gato 15kg" encuentra "EXCLNT ... Gato 15kg AR".
const porPalabras = (q: Q, columna: string, texto: string) => texto.split(/\s+/).reduce((a, w) => a.ilike(columna, `%${w}%`), q);

export async function ejecutarHerramienta(
  sb: Cliente,
  nombre: string,
  args: Record<string, unknown>,
  quien: Quien,
): Promise<{ resultado: unknown; propuesta?: Propuesta; enlace?: Enlace }> {
  if (!habilitada(nombre, quien)) return { resultado: { error: "Tu usuario no tiene permiso para eso. Pedíselo al administrador." } };
  if (nombre === "buscar_producto") {
    const t = limpiar(args.texto);
    if (!t) return { resultado: { error: "Falta el texto a buscar." } };
    const r = (await porPalabras(sb.from("panel_productos").select("id_producto,nombre,stock_actual,precio_publico,precio_oferta").eq("estado", "ACTIVO"), "nombre", t).limit(8)) as Resp;
    if (r.error) return { resultado: { error: r.error.message } };
    const filas = (r.data as Record<string, unknown>[] | null) ?? [];
    return { resultado: filas.length ? filas.map((p) => ({ producto: p.nombre, stock: p.stock_actual, precio: p.precio_oferta ?? p.precio_publico ?? "sin precio disponible" })) : { aviso: `Sin resultados para "${t}".` } };
  }
  if (nombre === "stock_bajo") {
    const r = (await sb.from("v_stock_bajo").select("nombre,stock_actual").order("nombre").limit(25)) as Resp;
    if (r.error) return { resultado: { error: r.error.message } };
    return { resultado: (r.data as unknown[] | null) ?? [] };
  }
  if (nombre === "saldo_proveedor") {
    const t = limpiar(args.nombre);
    if (!t) return { resultado: { error: "Falta el nombre del proveedor." } };
    const p = (await sb.from("proveedores").select("id_proveedor,razon_social").ilike("razon_social", `%${t}%`).limit(3)) as Resp;
    const provs = (p.data as { id_proveedor: number; razon_social: string }[] | null) ?? [];
    if (p.error || !provs.length) return { resultado: { aviso: `No encontré un proveedor "${t}".` } };
    const salida = [];
    for (const pr of provs) {
      // saldo_deuda es la deuda (positivo); saldo_resultante de los movimientos mezcla signos y no se usa.
      const c = (await sb.from("cuentas_proveedor").select("saldo_deuda").eq("id_proveedor", pr.id_proveedor).maybeSingle()) as Resp;
      salida.push({ proveedor: pr.razon_social, deuda: (c.data as { saldo_deuda?: number } | null)?.saldo_deuda ?? "sin dato" });
    }
    return { resultado: salida };
  }
  if (nombre === "consultar_ayuda") {
    const f = buscarAyuda(String(args.tema ?? ""), fragmentosAyuda().filter((x) => quien.rol === "administrador" || x.roles.includes(quien.rol ?? "")));
    if (!f.length) return { resultado: { aviso: "No hay nada en la ayuda sobre eso." } };
    // El enlace lo arma el servidor (el modelo lo inventaba). La ayuda va en un marco: no admite abrir una tarjeta por URL.
    return { resultado: f.map((x) => ({ titulo: x.titulo, texto: x.texto })), enlace: { href: "/panel/ayuda", label: `Ver en Ayuda: ${f[0].titulo}` } };
  }
  if (nombre === "preparar_venta") {
    const t = limpiar(args.producto);
    const cantidad = Number(args.cantidad ?? 1);
    if (!t || !(cantidad > 0)) return { resultado: { error: "Falta el producto o la cantidad es inválida." } };
    const r = (await porPalabras(sb.from("productos").select("id_producto,nombre").eq("estado", "ACTIVO"), "nombre", t).limit(2)) as Resp;
    const filas = (r.data as { id_producto: number; nombre: string }[] | null) ?? [];
    if (!filas.length) return { resultado: { aviso: `No encontré "${t}".` } };
    if (filas.length > 1) return { resultado: { aviso: "Hay más de un producto con ese nombre, pedí que sea más específico.", opciones: filas.map((f) => f.nombre) } };
    const propuesta: Propuesta = { tipo: "venta", id_producto: filas[0].id_producto, nombre: filas[0].nombre, cantidad };
    return { resultado: { propuesta: `Venta de ${cantidad} ${filas[0].nombre} lista para confirmar (todavía NO registrada).` }, propuesta };
  }
  return { resultado: { error: `Herramienta desconocida: ${nombre}` } };
}
