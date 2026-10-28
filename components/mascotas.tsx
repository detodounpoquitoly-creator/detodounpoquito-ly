// Selector de mascota de la tienda. No hay categorías de gato/perro en la base (son rubros: ALIMENTOS,
// ARTÍCULOS, QUÍMICOS): la mascota se deduce de las palabras del nombre del producto.
export type Mascota = "gato" | "perro";

const PATRONES: Record<Mascota, RegExp> = {
  // "gati" solo como palabra (marca Gati) para no tomar "Gatillo" (pulverizador).
  gato: /\b(gat(o|os|a|as|it\w*|olac)|gati\b|felin\w*|cat\w*|kitten\w*|michi\w*|miauk\w*)/i,
  perro: /\b(perr\w*|canin\w*|can\s?active|dog\w*|cachorr\w*|pupp\w*)/i,
};

export const esDe = (nombre: string, m: Mascota) => PATRONES[m].test(nombre);

export function Gatito() {
  return (
    <svg viewBox="0 0 120 100" aria-hidden className="h-20 w-24 sm:h-24 sm:w-28">
      <path className="cola cola-gato" d="M82 82 C104 82 110 62 99 50" fill="none" stroke="#e8893a" strokeWidth="8" strokeLinecap="round" />
      <ellipse cx="60" cy="76" rx="27" ry="19" fill="#f6a04d" />
      <ellipse cx="49" cy="92" rx="7" ry="4" fill="#fde1bd" />
      <ellipse cx="71" cy="92" rx="7" ry="4" fill="#fde1bd" />
      <g className="cabeza">
        <path className="oreja-gato" d="M41 33 L39 11 L56 25 Z" fill="#f6a04d" />
        <path d="M43 29 L42 17 L52 25 Z" fill="#f7b9c0" />
        <path d="M79 33 L81 11 L64 25 Z" fill="#f6a04d" />
        <path d="M77 29 L78 17 L68 25 Z" fill="#f7b9c0" />
        <circle cx="60" cy="44" r="22" fill="#f6a04d" />
        <path d="M55 23 q5 6 10 0 M50 26 q4 5 2 9 M70 26 q-4 5 -2 9" fill="none" stroke="#e8893a" strokeWidth="2.5" strokeLinecap="round" />
        <ellipse cx="60" cy="53" rx="11" ry="8" fill="#fde1bd" />
        <ellipse className="ojo" cx="51" cy="43" rx="3.2" ry="4.4" fill="#2b2b2b" />
        <ellipse className="ojo" cx="69" cy="43" rx="3.2" ry="4.4" fill="#2b2b2b" />
        <circle cx="52.2" cy="41.5" r="1.1" fill="#fff" />
        <circle cx="70.2" cy="41.5" r="1.1" fill="#fff" />
        <path d="M57 50 h6 l-3 3 Z" fill="#e46f7a" />
        <path d="M60 53 v2 M60 55 q-3 3 -6 1 M60 55 q3 3 6 1" fill="none" stroke="#7a4a2a" strokeWidth="1.4" strokeLinecap="round" />
        <path d="M47 52 h-12 M47 55 l-11 3 M73 52 h12 M73 55 l11 3" stroke="#b9875f" strokeWidth="1.2" strokeLinecap="round" />
      </g>
    </svg>
  );
}

export function Perrito() {
  return (
    <svg viewBox="0 0 120 100" aria-hidden className="h-20 w-24 sm:h-24 sm:w-28">
      <path className="cola cola-perro" d="M84 78 C98 74 102 62 98 54" fill="none" stroke="#b27a4f" strokeWidth="8" strokeLinecap="round" />
      <ellipse cx="60" cy="77" rx="27" ry="18" fill="#d4a373" />
      <ellipse cx="49" cy="92" rx="7" ry="4" fill="#f1dcc4" />
      <ellipse cx="71" cy="92" rx="7" ry="4" fill="#f1dcc4" />
      <g className="cabeza">
        {/* La animación va en el <g>: en el <ellipse> pisaría su rotate() de base. */}
        <g className="oreja"><ellipse cx="38" cy="40" rx="8" ry="16" fill="#8b5a3c" transform="rotate(18 38 40)" /></g>
        <g className="oreja"><ellipse cx="82" cy="40" rx="8" ry="16" fill="#8b5a3c" transform="rotate(-18 82 40)" /></g>
        <circle cx="60" cy="43" r="22" fill="#d4a373" />
        <ellipse cx="68" cy="38" rx="9" ry="8" fill="#b27a4f" />
        <ellipse cx="60" cy="54" rx="12" ry="9" fill="#f1dcc4" />
        <ellipse className="ojo" cx="51" cy="39" rx="3.2" ry="3.8" fill="#2b2b2b" />
        <ellipse className="ojo" cx="68" cy="39" rx="3.2" ry="3.8" fill="#2b2b2b" />
        <circle cx="52.2" cy="37.6" r="1.1" fill="#fff" />
        <circle cx="69.2" cy="37.6" r="1.1" fill="#fff" />
        <ellipse cx="60" cy="49" rx="4.5" ry="3.2" fill="#2b2b2b" />
        <path d="M60 52 v3 M60 55 q-4 3 -7 0 M60 55 q4 3 7 0" fill="none" stroke="#5a3a26" strokeWidth="1.4" strokeLinecap="round" />
        <path className="lengua" d="M56.5 57 h7 v4 a3.5 3.5 0 0 1 -7 0 Z" fill="#e46f7a" />
      </g>
    </svg>
  );
}

// Huellita para la animación de "camina" cuando la mascota está elegida.
function Huella({ demora }: { demora: number }) {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden style={{ animationDelay: `${demora}s` }}>
      <ellipse cx="12" cy="16" rx="5" ry="4.2" /><circle cx="6" cy="10" r="2.2" /><circle cx="10" cy="6.5" r="2.2" /><circle cx="14" cy="6.5" r="2.2" /><circle cx="18" cy="10" r="2.2" />
    </svg>
  );
}

const OPCIONES: { m: Mascota; titulo: string; Dibujo: () => React.JSX.Element }[] = [
  { m: "gato", titulo: "Gatos", Dibujo: Gatito },
  { m: "perro", titulo: "Perros", Dibujo: Perrito },
];

export default function SelectorMascota({ valor, onChange, conteos }: {
  valor: Mascota | null;
  onChange: (m: Mascota | null) => void;
  conteos: Record<Mascota, number>;
}) {
  return (
    <div role="group" aria-label="Productos por mascota" className="mb-4 grid grid-cols-2 gap-3">
      {OPCIONES.map(({ m, titulo, Dibujo }) => {
        const activo = valor === m;
        const otro = valor !== null && !activo;
        return (
          <button key={m} type="button" aria-pressed={activo} onClick={() => onChange(activo ? null : m)}
            className={`mascota group relative flex flex-col items-center gap-1 overflow-hidden rounded-2xl border p-3 text-center transition-all duration-200 sm:flex-row sm:gap-4 sm:p-4 sm:text-left
              hover:-translate-y-0.5 hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent
              ${activo ? "border-accent bg-accent/10 shadow-md" : "border-line bg-panel hover:border-accent/50"} ${otro ? "opacity-60 saturate-50 hover:opacity-100 hover:saturate-100" : ""}`}>
            <span className="shrink-0 transition-transform duration-200 group-hover:scale-105"><span className="dibujo block"><Dibujo /></span></span>
            {activo && <span className="huellas">{[0, 1, 2, 3].map((i) => <Huella key={i} demora={i * 0.3} />)}</span>}
            <span className="min-w-0">
              <span className="block text-base font-bold sm:text-lg">{titulo}</span>
              <span className="block text-xs text-muted sm:text-sm">{conteos[m]} productos</span>
              <span className={`mt-1 inline-block text-xs font-semibold ${activo ? "text-accent" : "text-muted group-hover:text-accent"}`}>
                {activo ? "Quitar filtro" : "Ver productos"}
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
