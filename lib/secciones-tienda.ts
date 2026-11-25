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
const ANIMALES = ["cachorros", "perros", "gatos", "gatitos", "otros"] as const;
type Animal = (typeof ANIMALES)[number];

// Claves compatibles: el armador guardó las secciones viejas (alimentos, perros, …).
// Al leerlas, activamos también las nuevas claves animal-tipo para que no quede el menú vacío.
export function keysTiendaActivas(keys: string[]): string[] {
  const base = ["todas", SECCION_FRACCIONADOS, ...SECCIONES_PANEL.flatMap((s) => [s.key, ...(s.subs ?? []).map((x) => x.key)])];
  if (!keys.length) return base;
  const out = new Set(keys);
  const mapa: Record<string, string[]> = {
    alimentos: ANIMALES.flatMap((a) => [a, `${a}-alimentos`]),
    accesorios: ANIMALES.flatMap((a) => [`${a}-accesorios`]),
    cachorros: ["cachorros", "cachorros-alimentos", "cachorros-accesorios"],
    perros: ["perros", "perros-alimentos", "perros-accesorios"],
    gatos: ["gatos", "gatos-alimentos", "gatos-accesorios"],
    gatitos: ["gatitos", "gatitos-alimentos", "gatitos-accesorios"],
    otros: ["otros", "otros-alimentos", "otros-accesorios"],
  };
  for (const [vieja, nuevas] of Object.entries(mapa)) if (keys.includes(vieja)) nuevas.forEach((k) => out.add(k));
  return base.filter((k) => out.has(k));
}

export const SECCIONES_PANEL: SeccionPanel[] = [
  ...ANIMALES.map((a): SeccionPanel => ({
    key: a,
    nombre: a === "perros" ? "Perros Adultos" : a === "otros" ? "Otros animales" : a[0].toUpperCase() + a.slice(1),
    icono: a === "cachorros" ? "🐶" : a === "perros" ? "🐕" : a === "gatos" ? "🐱" : a === "gatitos" ? "🐈" : "🐰",
    subs: [
      { key: `${a}-alimentos`, nombre: "Alimentos", icono: "🥣" },
      { key: `${a}-accesorios`, nombre: "Accesorios", icono: "🎀" },
    ],
  })),
  { key: "alimentos", nombre: "Alimentos balanceados", icono: "🥣" },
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
    if (sub) return sub.key.includes("-") ? `${s.nombre} · ${sub.nombre}` : sub.nombre;
  }
  return SECCIONES_TIENDA.find((s) => s.key === key)?.nombre;
}

const norm = (t: string) => (t ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

const ES_PILETA = /pileta|cloro|piscina|nataclor|alguicida/;
const ES_JARDIN = /rastrillo|floracion|fertifox|hortal|coxan|sacahoja|bulla|semilla|maceta|fertiliz|jardin/;
const ES_ALIMENTO = /alimento|racion|croqueta|pedigree|premium|sabrositos|dr\.? perrot|mr\.? pet/;
const ES_ACCESORIO = /talle|escoba|zocalo|cepillo|bebedero|comedero|cama|transportadora/;

// La primera palabra animal del nombre gana: cachorro → gatito → gato → perro/adulto → otros.
function animalDe(n: string): Animal | null {
  if (/\bcachorros?\b/.test(n)) return "cachorros";
  if (/\bgatitos?\b/.test(n)) return "gatitos";
  if (/\bgatos?\b/.test(n) || /felin/.test(n)) return "gatos";
  if (/\badultos?\b/.test(n) || /\bperros?\b/.test(n)) return "perros";
  if (ES_OTROS_PALABRA.test(n) || /\bcereales?\b/.test(n)) return "otros";
  return null;
}

// Regla acordada con Ly: con guion `-` es Alimentos; sin guion es Accesorios. No se renombra nada.
const tipoDe = (n: string) => (n.includes("-") ? "alimentos" : "accesorios");

// Devuelve la key de sección o null (sin sección: solo aparece en "Todos"). La usa el catálogo compartido.
export function seccionDe(p: { nombre: string; categoria?: string | null }): string | null {
  const n = norm(p.nombre);
  if (ES_PILETA.test(n)) return "pileta";
  if (ES_JARDIN.test(n)) return "jardin";
  const animal = animalDe(n);
  if (animal) return `${animal}-${tipoDe(n)}`;
  if (ES_ACCESORIO.test(n)) return "accesorios";
  if (ES_HOGAR.test(n)) return "hogar";
  return null;
}

// Accesorios para mascotas: no alimento y con palabras de accesorio o de mascota.
const ES_ACCESORIO_MASCOTA = /bebedero|comedero|transportadora|\bcama\b|collar|correa|colchoneta|moises|juguete|rascador|pipeta|comprimido|antipulg|antipara|shampoo|champ|\bcana/;

// Palabras de otros animales, como palabra completa.
const ES_OTROS_PALABRA = /\b(pajaros?|loros?|conejos?|hamsters?|guinea|ratones?|raton|tortugas?|peces|pez|roedores?|viruta|jaula|pecera)\b/;

// Pertenencia al menú lateral: sección por animal + subsección por tipo, más las secciones especiales.
export function seccionesDe(p: { nombre: string; marca?: string | null; categoria?: string | null }): string[] {
  const n = norm(p.nombre);
  const m = norm(p.marca ?? "");
  const out: string[] = [];
  const animal = animalDe(n);
  if (animal) out.push(animal, `${animal}-${tipoDe(n)}`);
  else {
    const alimento = (p.categoria ?? "").toUpperCase().startsWith("ALIMENTO") || ES_ALIMENTO.test(n);
    if (alimento) out.push("alimentos");
    if (ES_ACCESORIO_MASCOTA.test(n)) out.push("accesorios");
  }
  if (ES_HOGAR.test(n)) out.push("hogar");
  if (ES_JARDIN.test(n)) out.push("jardin");
  if (ES_PILETA.test(n)) out.push("pileta");
  if (/saphirus/.test(n) || /saphirus/.test(m)) out.push("saphirus");
  if (/walker/.test(n) || /walker/.test(m)) out.push("walker");
  return [...new Set(out)];
}

const ES_HOGAR = /lavandina|detergente|\bcif\b|jabon|esponja|trapo|franela|mopa|balde|walker|harpic|\bvim\b|\bpoet\b|ayudin|limpia|mr musculo|virulana|\bvela|percha|saphirus|difusor|ambiental|aromatiz|sahumerio|fosforo|encendedor|naftalina|lampar|bolsas|papel higienico|raid|matamosca|fuyi|glade|lysoform|pulverizador|barrendero|secador|cubo|rejilla|sopapa|pinos/;
