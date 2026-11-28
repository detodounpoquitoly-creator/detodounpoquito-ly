// Poda la ayuda (content/ayuda.html) según quién la abre, para que el iframe muestre
// exactamente lo que a esa persona le corresponde:
// - administrador: ve toda la ayuda, tal cual está en el archivo;
// - vendedor: ve solo las tarjetas de su rol (data-roles con "vendedor" o "todos") cuyos
//   permisos tenga;
// - cliente (u otro rol): no ve ayuda del panel.
//
// Cada tarjeta declara qué permiso necesita con dos atributos en content/ayuda.html:
// - data-perm: secciones del menú (claves de SECCIONES); basta con tener una;
// - data-campo: casilleros de Producto venta (claves de CAMPOS_PRODUCTO); basta con uno.
// Si una tarjeta tiene los dos, exige los dos grupos. Sin atributo, no pide permiso.
//
// Además se retiran los avisos (div.notice[data-roles]) que no aplican, las secciones que
// quedan sin tarjetas, los chips "Soy…" que ya no tienen contenido y los enlaces
// (accesos rápidos y referencias internas) que apunten a una tarjeta podada.

export type VistaAyuda = { rol: string | null; permisos: string[] };

// Mismas suposiciones que partirAyuda (lib/asistente-ayuda.ts): tarjetas y secciones sin anidar.
const TARJETA = /<details class="card"([^>]*)>([\s\S]*?)<\/details>/g;
const AVISO = /<div class="notice" data-roles="([^"]*)">[\s\S]*?<\/div>/g;
const SECCION = /<section class="section"[\s\S]*?<\/section>/g;
const CHIP = /<button type="button" data-rol="(?:admin|cliente)"[^>]*>[^<]*<\/button>/g;
const ENLACE = /<a [^>]*href="#([^"]+)"[^>]*>[\s\S]*?<\/a>/g;
// Frases que apuntan a tarjetas de otro rol (p. ej. la guía del cliente vista desde el panel).
const MARCA = /<span data-roles="([^"]*)">[\s\S]*?<\/span>/g;

const attr = (attrs: string, nombre: string) => attrs.match(new RegExp(`${nombre}="([^"]*)"`))?.[1] ?? "";
const lista = (s: string) => s.split(/\s+/).filter(Boolean);
const tieneAlguno = (claves: string[], permisos: string[]) => claves.some((k) => permisos.includes(k));

export function podarAyuda(html: string, { rol, permisos }: VistaAyuda): string {
  if (rol === "administrador") return html;
  if (rol !== "vendedor") return ""; // el cliente no ve la ayuda del panel

  // Tarjetas: del vendedor y con los permisos que tiene (se conservan sus ids para los enlaces).
  const ids = new Set<string>();
  let out = html.replace(TARJETA, (bloque, attrs: string) => {
    const roles = lista(attr(attrs, "data-roles"));
    const perm = attr(attrs, "data-perm");
    const campo = attr(attrs, "data-campo");
    const okRol = roles.includes("vendedor") || roles.includes("todos");
    const okPerm = (!perm || tieneAlguno(lista(perm), permisos)) && (!campo || tieneAlguno(lista(campo), permisos));
    if (!okRol || !okPerm) return "";
    ids.add(attr(attrs, "id"));
    return bloque;
  });

  // Avisos sueltos y frases marcadas que no son del vendedor.
  out = out.replace(AVISO, (bloque, roles: string) => (tieneAlguno(lista(roles), ["vendedor", "todos"]) ? bloque : ""));
  out = out.replace(MARCA, (bloque, roles: string) => (tieneAlguno(lista(roles), ["vendedor", "todos"]) ? bloque : ""));

  // Secciones que quedaron sin ninguna tarjeta.
  out = out.replace(SECCION, (bloque) => (/<details class="card"/.test(bloque) ? bloque : ""));

  // Chips "Soy…" sin contenido (para el vendedor ya no hay vista de administrador ni de cliente).
  out = out.replace(CHIP, "");

  // Enlaces a tarjetas que ya no están (los rápidos: "Crear un producto", "Cargar comprobante"…).
  out = out.replace(ENLACE, (bloque, id: string) => (ids.has(id) ? bloque : ""));
  out = out.replace(/<div class="quick"><\/div>/g, "");

  return out;
}
