"use client";
export default function Imprimir() {
  return (
    <button onClick={() => window.print()} className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-fg">
      Imprimir / guardar PDF
    </button>
  );
}
