// Secciones de la tienda cliente. Primera versión: se asignan por palabras clave del nombre y la categoría.
// Cuando se decida, el admin podrá asignarlas en la base (campo `seccion`); hasta entonces esta es la fuente.
// Orden de las reglas: la primera que coincide gana.

export type SeccionTienda = { key: string; nombre: string; icono: string };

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
  if (ES_OTROS.test(n) && !/escoba|cepillo/.test(n)) return "otros";
  if (ES_ACCESORIO.test(n) && !gato) return "accesorios";
  if (gato && (ES_ALIMENTO.test(n) || ES_PRODUCTO_MASCOTA.test(n))) return "gato";
  if (perro && (ES_ALIMENTO.test(n) || ES_PRODUCTO_MASCOTA.test(n))) return "perro";
  if (!gato && !perro && (p.categoria ?? "").toUpperCase().startsWith("ALIMENTO")) return null;
  if (gato) return "gato";
  if (perro) return "perro";
  // Hogar: limpieza y artículos generales. Última regla: no pisa las secciones de mascotas ni jardín/pileta.
  if (ES_HOGAR.test(n)) return "hogar";
  return null;
}

const ES_HOGAR = /lavandina|detergente|\bcif\b|jabon|esponja|trapo|franela|mopa|balde|walker|harpic|\bvim\b|\bpoet\b|ayudin|limpia|mr musculo|virulana|\bvela|percha|saphirus|difusor|ambiental|aromatiz|sahumerio|fosforo|encendedor|naftalina|lampar|bolsas|papel higienico|raid|matamosca|fuyi|glade|lysoform|pulverizador|barrendero|secador|cubo|rejilla|sopapa|pinos/;
