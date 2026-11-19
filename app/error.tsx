"use client";
import Link from "next/link";
import { Gatito } from "@/components/mascotas";

export default function Error({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="grid min-h-screen place-items-center px-4">
      <div className="w-full max-w-sm space-y-4 rounded-2xl border border-line bg-panel p-6 text-center">
        <span className="mascota inline-block"><Gatito /></span>
        <h1 className="text-xl font-bold">Algo salió mal</h1>
        <p className="text-sm text-muted">Tuvimos un problema al mostrar esta página. Probá de nuevo; si sigue pasando, escribinos por WhatsApp.</p>
        <button onClick={() => reset()} className="w-full rounded-lg bg-accent py-2.5 text-sm font-semibold text-accent-fg">Reintentar</button>
        <Link href="/" className="block w-full text-sm text-muted hover:text-fg">Volver al inicio</Link>
      </div>
    </main>
  );
}
