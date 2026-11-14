import { Perrito } from "@/components/mascotas";

// Cargador de la tienda: el perrito olfatea mientras llegan los productos.
export default function Cargando() {
  return (
    <div aria-busy="true" aria-label="Cargando productos" className="space-y-6">
      <div className="flex flex-col items-center gap-2 py-6 text-muted">
        <span className="mascota dtup-olfatear" data-activo><Perrito /></span>
        <p className="text-sm">Olfateando los productos…</p>
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
        {Array.from({ length: 8 }).map((_, i) => <div key={i} className="h-64 animate-pulse rounded-xl border border-line bg-panel" />)}
      </div>
    </div>
  );
}
