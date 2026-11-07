export default function Cargando() {
  return (
    <div aria-busy="true" aria-label="Cargando productos" className="animate-pulse space-y-4">
      <div className="h-11 rounded-full bg-panel" />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
        {Array.from({ length: 8 }).map((_, i) => <div key={i} className="h-64 rounded-xl border border-line bg-panel" />)}
      </div>
    </div>
  );
}
