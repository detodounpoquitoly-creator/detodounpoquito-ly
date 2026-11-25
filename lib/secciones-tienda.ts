// Secciones de la tienda cliente. Primera versión: se asignan por palabras clave del nombre y la categoría.
// Cuando se decida, el admin podrá asignarlas en la base (campo `seccion`); hasta entonces esta es la fuente.
// Orden de las reglas: la primera que coincide gana.

export type SeccionTienda = { key: string; nombre: string; icono: string };
export type SeccionPanel = SeccionTienda & { subs?: SeccionTienda[] };

export const SECCIONES_TIENDA: SeccionTienda[] = [
  { key: "perro", nombre: "Perro", icono: "🐶" },
  { key: "gato", nombre: "Gato", icono: "🐱" },
  { key: "otros", nombre: "Otros animales", icono: "🐰" },
  { key: "accesorios", nombre: "Accesorios", icono: "🎀" },
  { key: "jardin", nombre: "Jardín", icono: "🌿" },
  { key: "pileta", nombre: "Pileta", icono: "🏊" },
  { key: "hogar", nombre: "Hogar", icono: "🏠" },
];

// Sección propia de la tienda: productos que se venden fraccionados (es_fraccion). No sale de las reglas de abajo.
export const SECCION_FRACCIONADOS = "fraccionados";

// Panel lateral de la tienda (en este orden). Una misma publicación puede estar en más de una sección.
export const SECCIONES_PANEL: SeccionPanel[] = [
  {
    key: "alimentos", nombre: "Alimentos balanceados", icono: "🥣",
    subs: [
      { key: "cachorros", nombre: "Cachorros", icono: "🐶" },
      { key: "perros", nombre: "Perros", icono: "🐕" },
      { key: "gatos", nombre: "Gatos", icono: "🐱" },
      { key: "gatitos", nombre: "Gatitos", icono: "🐈" },
      { key: "otros", nombre: "Otros animales", icono: "🐰" },
    ],
  },
  { key: "accesorios", nombre: "Accesorios para mascotas", icono: "🎀" },
  { key: "hogar", nombre: "Artículos de limpieza", icono: "🧽" },
  { key: "jardin", nombre: "Artículos para el jardín", icono: "🌿" },
  { key: "pileta", nombre: "Artículos para pileta", icono: "🏊" },
  { key: "saphirus", nombre: "Saphirus", icono: "💧" },
  { key: "walker", nombre: "Walker", icono: "🧴" },
];

// Nombre visible de cualquier key del panel (incluye subcategorías).
export function nombreSeccion(key: string): string | undefined {
  for (const s of SECCIONES_PANEL) {
    if (s.key === key) return s.nombre;
    const sub = s.subs?.find((x) => x.key === key);
    if (sub) return sub.nombre;
  }
  return SECCIONES_TIENDA.find((s) => s.key === key)?.nombre;
}

const norm = (t: string) => (t ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

const ES_PILETA = /pileta|cloro|piscina|nataclor|alguicida/;
const ES_JARDIN = /rastrillo|floracion|fertifox|hortal|coxan|sacahoja|bulla|semilla|maceta|fertiliz|jardin/;
const ES_GATO = /\bgato|gatit|felin/;
const ES_PERRO = /\bperr|cachorr|canin|\bdog|raza|talle/;
const ES_ALIMENTO = /alimento|racion|croqueta|pedigree|premium|sabrositos|dr\.? perrot|mr\.? pet/;
const ES_PRODUCTO_MASCOTA = /collar|correa|colchoneta|moises|pipeta|comprimido|antipulg|antipara|rascador|juguete|cana|shampoo|champ/;
const ES_OTROS = /pajaro|loro|conejo|hamster|guinea|raton|tortuga|pez|roedor|bebenrat|viruta|jaula|pecera/;
const ES_ACCESORIO = /talle|escoba|zocalo|cepillo|bebedero|comedero|cama|transportadora/;

// Devuelve la key de sección o null (sin sección: solo aparece en "Todos").
export function seccionDe(p: { nombre: string; categoria?: string | null }): string | null {
  const n = norm(p.nombre);
  if (ES_PILETA.test(n)) return "pileta";
  if (ES_JARDIN.test(n)) return "jardin";
  const gato = ES_GATO.test(n);
  const perro = ES_PERRO.test(n);
  // «Adulto» es alimento para perro, salvo que el nombre diga gato/gatito.
  const adulto = /\badultos?\b/.test(n) && !gato;
  if (ES_OTROS.test(n) && !/escoba|cepillo/.test(n)) return "otros";
  if (/\bcereales?\b/.test(n) && !gato && !perro && !adulto) return "otros";
  if (ES_ACCESORIO.test(n) && !gato) return "accesorios";
  if (gato && (ES_ALIMENTO.test(n) || ES_PRODUCTO_MASCOTA.test(n))) return "gato";
  if ((perro || adulto) && (ES_ALIMENTO.test(n) || ES_PRODUCTO_MASCOTA.test(n))) return "perro";
  if (!gato && !perro && !adulto && (p.categoria ?? "").toUpperCase().startsWith("ALIMENTO")) return null;
  if (gato) return "gato";
  if (perro || adulto) return "perro";
  // Hogar: limpieza y artículos generales. Última regla: no pisa las secciones de mascotas ni jardín/pileta.
  if (ES_HOGAR.test(n)) return "hogar";
  return null;
}

// Accesorios para mascotas: no alimento y con palabras de accesorio o de mascota.
const ES_ACCESORIO_MASCOTA = /bebedero|comedero|transportadora|\bcama\b|collar|correa|colchoneta|moises|juguete|rascador|pipeta|comprimido|antipulg|antipara|shampoo|champ|\bcana/;

// Palabras de otros animales, como palabra completa.
const ES_OTROS_PALABRA = /\b(pajaros?|loros?|conejos?|hamsters?|guinea|ratones?|raton|tortugas?|peces|pez|roedores?|viruta|jaula|pecera)\b/;

// Pertenencia múltiple al panel lateral (alimentos, accesorios, limpieza, jardín, pileta, marcas).
export function seccionesDe(p: { nombre: string; marca?: string | null; categoria?: string | null }): string[] {
  const n = norm(p.nombre);
  const m = norm(p.marca ?? "");
  const out: string[] = [];
  const alimento = (p.categoria ?? "").toUpperCase().startsWith("ALIMENTO") || ES_ALIMENTO.test(n);
  if (alimento) out.push("alimentos");
  // Palabra completa en el nombre (sin tildes): gatito no entra en gato, y un producto puede estar en varias secciones.
  if (/\bcachorros?\b/.test(n)) out.push("cachorros");
  if (/\bgatitos?\b/.test(n)) out.push("gatitos");
  if (/\bgatos?\b/.test(n)) out.push("gatos");
  if (/\bperros?\b/.test(n)) out.push("perros");
  // «Adulto» manda a Perros, salvo en nombres de gato. Gana sobre «Cereales».
  if (/\badultos?\b/.test(n) && !/\bgatitos?\b/.test(n) && !/\bgatos?\b/.test(n) && !out.includes("perros")) out.push("perros");
  if (ES_OTROS_PALABRA.test(n)) out.push("otros");
  // «Cereales» manda a Otros animales, salvo que el nombre ya indique un animal (Adulto incluido).
  const animalExplicito = /\b(cachorros?|gatitos?|gatos?|perros?|adultos?)\b/.test(n) || ES_OTROS_PALABRA.test(n);
  if (/\bcereales?\b/.test(n) && !animalExplicito && !out.includes("otros")) out.push("otros");
  if (!alimento && (ES_ACCESORIO_MASCOTA.test(n) || ES_OTROS_PALABRA.test(n))) out.push("accesorios");
  if (ES_HOGAR.test(n)) out.push("hogar");
  if (ES_JARDIN.test(n)) out.push("jardin");
  if (ES_PILETA.test(n)) out.push("pileta");
  if (/saphirus/.test(n) || /saphirus/.test(m)) out.push("saphirus");
  if (/walker/.test(n) || /walker/.test(m)) out.push("walker");
  return out;
}

const ES_HOGAR = /lavandina|detergente|\bcif\b|jabon|esponja|trapo|franela|mopa|balde|walker|harpic|\bvim\b|\bpoet\b|ayudin|limpia|mr musculo|virulana|\bvela|percha|saphirus|difusor|ambiental|aromatiz|sahumerio|fosforo|encendedor|naftalina|lampar|bolsas|papel higienico|raid|matamosca|fuyi|glade|lysoform|pulverizador|barrendero|secador|cubo|rejilla|sopapa|pinos/;
