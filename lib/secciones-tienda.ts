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
// Limp. Sueltos: categoría QUÍMICOS.
export const SECCION_LIMP_SUELTOS = "limp-sueltos";

// Claves de subsección de alimentos (únicas en el panel).
const SUB_ALIMENTOS = {
  perros: "perros-alimentos",
  cachorros: "cachorros-alimentos",
  gatos: "gatos-alimentos",
  gatitos: "gatitos-alimentos",
  otros: "otros-alimentos",
} as const;
// Claves de subsección de accesorios.
const SUB_ACCESORIOS = {
  perros: "perros-accesorios",
  gatos: "gatos-accesorios",
  otros: "otros-accesorios",
} as const;

type SubAlimentos = (typeof SUB_ALIMENTOS)[keyof typeof SUB_ALIMENTOS];
type SubAccesorios = (typeof SUB_ACCESORIOS)[keyof typeof SUB_ACCESORIOS];

// Claves compatibles: el armador guardó las secciones viejas (alimentos, perros, …).
// Al leerlas, activamos también las claves nuevas del panel para que no quede el menú vacío.
export function keysTiendaActivas(keys: string[]): string[] {
  const base = ["todas", SECCION_FRACCIONADOS, ...SECCIONES_PANEL.flatMap((s) => [s.key, ...(s.subs ?? []).map((x) => x.key)])];
  if (!keys.length) return base;
  const out = new Set(keys);
  // Sección nueva: siempre visible aunque el Laboratorio tenga guardado un armado anterior.
  out.add(SECCION_LIMP_SUELTOS);
  const mapa: Record<string, string[]> = {
    alimentos: ["alimentos", SUB_ALIMENTOS.perros, SUB_ALIMENTOS.cachorros, SUB_ALIMENTOS.gatos, SUB_ALIMENTOS.gatitos, SUB_ALIMENTOS.otros],
    accesorios: ["accesorios", SUB_ACCESORIOS.perros, SUB_ACCESORIOS.gatos, SUB_ACCESORIOS.otros],
    perros: ["perros", SUB_ALIMENTOS.perros, SUB_ACCESORIOS.perros],
    cachorros: ["cachorros", SUB_ALIMENTOS.cachorros],
    gatos: ["gatos", SUB_ALIMENTOS.gatos, SUB_ACCESORIOS.gatos],
    gatitos: ["gatitos", SUB_ALIMENTOS.gatitos],
    otros: ["otros", SUB_ALIMENTOS.otros, SUB_ACCESORIOS.otros],
  };
  for (const [vieja, nuevas] of Object.entries(mapa)) if (keys.includes(vieja)) nuevas.forEach((k) => out.add(k));
  return base.filter((k) => out.has(k));
}

// Panel lateral de la tienda (en este orden). Alimentos y Accesorios son secciones principales con subsecciones de animal.
export const SECCIONES_PANEL: SeccionPanel[] = [
  {
    key: "alimentos", nombre: "Alimentos balanceados", icono: "🥣",
    subs: [
      { key: SUB_ALIMENTOS.perros, nombre: "Perros", icono: "🐕" },
      { key: SUB_ALIMENTOS.cachorros, nombre: "Cachorros", icono: "🐶" },
      { key: SUB_ALIMENTOS.gatos, nombre: "Gatos", icono: "🐱" },
      { key: SUB_ALIMENTOS.gatitos, nombre: "Gatitos", icono: "🐈" },
      { key: SUB_ALIMENTOS.otros, nombre: "Otros animales", icono: "🐰" },
    ],
  },
  {
    key: "accesorios", nombre: "Accesorios para mascotas", icono: "🎀",
    subs: [
      { key: SUB_ACCESORIOS.perros, nombre: "Perros", icono: "🐕" },
      { key: SUB_ACCESORIOS.gatos, nombre: "Gatos", icono: "🐱" },
      { key: SUB_ACCESORIOS.otros, nombre: "Otros animales", icono: "🐰" },
    ],
  },
  { key: "hogar", nombre: "Artículos de limpieza", icono: "🧽" },
  { key: SECCION_LIMP_SUELTOS, nombre: "Limp. Sueltos", icono: "🧪" },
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
    if (sub) return `${s.nombre} · ${sub.nombre}`;
  }
  return SECCIONES_TIENDA.find((s) => s.key === key)?.nombre;
}

const norm = (t: string) => (t ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

const ES_PILETA = /pileta|cloro|piscina|nataclor|alguicida/;
const ES_JARDIN = /rastrillo|floracion|fertifox|hortal|coxan|sacahoja|bulla|semilla|maceta|fertiliz|jardin/;
const ES_ALIMENTO = /alimento|racion|croqueta|pedigree|premium|sabrositos|dr\.? perrot|mr\.? pet/;
const ES_ACCESORIO = /talle|escoba|zocalo|cepillo|bebedero|comedero|cama|transportadora/;

// La primera palabra animal del nombre gana: cachorro → gatito → gato → perro/adulto → otros.
type AnimalKey = "cachorros" | "perros" | "gatos" | "gatitos" | "otros";
function animalDe(n: string): AnimalKey | null {
  if (/\bcachorros?\b/.test(n)) return "cachorros";
  if (/\bgatitos?\b/.test(n)) return "gatitos";
  if (/\bgatos?\b/.test(n) || /felin/.test(n)) return "gatos";
  if (/\badultos?\b/.test(n) || /\bperros?\b/.test(n)) return "perros";
  if (ES_OTROS_PALABRA.test(n) || /\bcereales?\b/.test(n)) return "otros";
  return null;
}

// Clave de subsección de Alimentos para un animal dado.
function subAlimentosKey(animal: AnimalKey): SubAlimentos | null {
  switch (animal) {
    case "perros": return SUB_ALIMENTOS.perros;
    case "cachorros": return SUB_ALIMENTOS.cachorros;
    case "gatos": return SUB_ALIMENTOS.gatos;
    case "gatitos": return SUB_ALIMENTOS.gatitos;
    case "otros": return SUB_ALIMENTOS.otros;
  }
  return null;
}

// Clave de subsección de Accesorios para un animal dado.
function subAccesoriosKey(animal: AnimalKey): SubAccesorios | null {
  switch (animal) {
    case "perros": return SUB_ACCESORIOS.perros;
    case "gatos": return SUB_ACCESORIOS.gatos;
    case "otros": return SUB_ACCESORIOS.otros;
  }
  return null;
}

// Regla acordada con Ly: con guion `-` es Alimentos; sin guion es Accesorios.
const tipoDe = (n: string) => (n.includes("-") ? "alimentos" : "accesorios");

// Devuelve la key de sección o null (sin sección: solo aparece en "Todos"). La usa el catálogo compartido.
export function seccionDe(p: { nombre: string; categoria?: string | null }): string | null {
  const n = norm(p.nombre);
  if (ES_PILETA.test(n)) return "pileta";
  if (ES_JARDIN.test(n)) return "jardin";
  const animal = animalDe(n);
  if (animal) {
    if (tipoDe(n) === "alimentos") return subAlimentosEstricta(n, animal) ?? "alimentos";
    return subAccesoriosKey(animal) ?? null;
  }
  if (ES_ACCESORIO.test(n)) return "accesorios";
  if (ES_HOGAR.test(n)) return "hogar";
  return null;
}

// Reglas de fraccionado por PADRE (acordado con Ly):
// El fraccionado va a la subsección de Alimentos de su padre según el NOMBRE DEL PADRE.
// Requisito: el nombre del padre debe contener la palabra clave Y un guion "-" (en cualquier lugar).
// Case-insensitive. Orden: perros → cachorros → gatos → gatitos.
export function subseccionFraccionadoDePadre(nombrePadre: string): SubAlimentos | null {
  const n = norm(nombrePadre);
  if (!n.includes("-")) return null;
  if (/\badultos?\b/.test(n)) return SUB_ALIMENTOS.perros;
  if (/\bcachorros?\b/.test(n)) return SUB_ALIMENTOS.cachorros;
  if (/\bgatos?\b/.test(n)) return SUB_ALIMENTOS.gatos;
  if (/\bgatitos?\b/.test(n)) return SUB_ALIMENTOS.gatitos;
  return null;
}

// Subsección de Alimentos por el nombre propio (regla de Ly; el guion "-" ya se exige en tipoDe):
// Perros = "adulto"/"adultos" · Cachorros = "cachorro(s)" · Gatos = "gato(s)" · Gatitos = "gatito(s)".
// "perro" sin "adulto" queda en Alimentos sin subsección. Otros animales: sin cambios.
function subAlimentosEstricta(n: string, animal: AnimalKey): SubAlimentos | null {
  if (animal === "perros" && !/\badultos?\b/.test(n)) return null;
  return subAlimentosKey(animal);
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
  if (animal) {
    const keyAccesorios = subAccesoriosKey(animal);
    // Si tiene guion, el producto es Alimentos; la subsección sale de la regla estricta (subAlimentosEstricta).
    if (tipoDe(n) === "alimentos") {
      out.push("alimentos");
      const sub = subAlimentosEstricta(n, animal);
      if (sub) out.push(sub);
    } else {
      if (keyAccesorios) out.push("accesorios", keyAccesorios);
    }
  } else {
    const alimento = (p.categoria ?? "").toUpperCase().startsWith("ALIMENTO") || ES_ALIMENTO.test(n);
    if (alimento) out.push("alimentos");
    if (ES_ACCESORIO_MASCOTA.test(n)) out.push("accesorios");
  }
  // Ly: Saphirus y Walker van solo a su sección, no a Artículos de limpieza.
  const esSaphirus = /saphirus/.test(n) || /saphirus/.test(m);
  const esWalker = /walker/.test(n) || /walker/.test(m);
  // Ly: Limp. Sueltos = productos de categoría QUÍMICOS (los fraccionados van dentro de la tarjeta del padre).
  if (norm(p.categoria ?? "").startsWith("quimico")) out.push(SECCION_LIMP_SUELTOS);
  if (ES_HOGAR.test(n) && !esSaphirus && !esWalker) out.push("hogar");
  if (ES_JARDIN.test(n)) out.push("jardin");
  if (ES_PILETA.test(n)) out.push("pileta");
  if (esSaphirus) out.push("saphirus");
  if (esWalker) out.push("walker");
  return [...new Set(out)];
}

const ES_HOGAR = /lavandina|detergente|\bcif\b|jabon|esponja|trapo|franela|mopa|balde|walker|harpic|\bvim\b|\bpoet\b|ayudin|limpia|mr musculo|virulana|\bvela|percha|saphirus|difusor|ambiental|aromatiz|sahumerio|fosforo|encendedor|naftalina|lampar|bolsas|papel higienico|raid|matamosca|fuyi|glade|lysoform|pulverizador|barrendero|secador|cubo|rejilla|sopapa|pinos/;
