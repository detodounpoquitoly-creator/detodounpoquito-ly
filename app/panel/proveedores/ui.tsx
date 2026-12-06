// Piezas de interfaz compartidas por la página de proveedores y sus ventanas.
export const inputCls =
  "w-full rounded-md border border-line bg-panel px-3 py-2 text-sm outline-none focus:border-accent";
export const btn = "rounded-md border border-line px-3 py-1.5 text-sm font-medium hover:bg-hover disabled:opacity-50";
export const btnPrimary = "rounded-md border border-accent bg-accent px-3 py-1.5 text-sm font-medium text-accent-fg hover:bg-accent/90 disabled:opacity-50";
export const etiqueta = "block text-xs font-semibold text-muted mb-1 uppercase tracking-wide";

export const money = (n: number) =>
  n.toLocaleString("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 2 });

export const fechaCorta = (f: string) => {
  const [y, m, d] = (f || "").slice(0, 10).split("-");
  return y && m && d ? `${d}/${m}/${y}` : "—";
};

export const hoy = () => new Date().toISOString().slice(0, 10);

export function Modal({ titulo, subtitulo, onCerrar, ancho = "max-w-3xl", children }: {
  titulo: string; subtitulo?: React.ReactNode; onCerrar: () => void; ancho?: string; children: React.ReactNode;
}) {
  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
      <div className={`rounded-lg border border-line bg-panel p-6 w-full ${ancho} max-h-[90vh] flex flex-col shadow-xl`}>
        <div className="flex items-start justify-between gap-4 mb-4">
          <div>
            <h2 className="text-lg font-bold">{titulo}</h2>
            {subtitulo && <p className="text-sm text-muted mt-0.5">{subtitulo}</p>}
          </div>
          <button onClick={onCerrar} className={btn + " shrink-0"}>Cerrar</button>
        </div>
        <div className="overflow-y-auto flex-1">{children}</div>
      </div>
    </div>
  );
}

export function Aviso({ ok, children }: { ok?: boolean; children: React.ReactNode }) {
  return (
    <p className={`rounded-md border p-2 text-sm ${ok ? "border-neutral-500/30 bg-neutral-500/5 text-neutral-700 dark:text-neutral-400" : "border-neutral-500/30 bg-neutral-500/5 text-neutral-600"}`}>
      {children}
    </p>
  );
}
