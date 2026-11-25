"use client";

import { useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { useRouter } from "next/navigation";
import CargarLista from "../proveedores/cargar-lista";

// Ly: la carga de listas del proveedor (componente que ya existía pero no estaba conectado
// a ninguna pantalla) se usa desde Drive → Listas.
export default function ListasCarga({ proveedores }: {
  proveedores: { id_proveedor: number; razon_social: string }[];
}) {
  const router = useRouter();
  const [idProv, setIdProv] = useState<number | "">("");
  const [abierto, setAbierto] = useState(false);
  // La carga de listas la exige administrador en el servidor: a los demás no se les muestra el botón.
  const [esAdmin, setEsAdmin] = useState(false);
  useEffect(() => {
    const sb = supabaseBrowser();
    sb.auth.getUser().then(async ({ data }) => {
      if (!data.user) return;
      const { data: p } = await sb.from("perfiles").select("rol").eq("id", data.user.id).single();
      setEsAdmin(p?.rol === "administrador");
    });
  }, []);
  const prov = proveedores.find((p) => p.id_proveedor === Number(idProv)) ?? null;

  if (!esAdmin) return null;
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-end gap-2">
        <select value={idProv} onChange={(e) => setIdProv(e.target.value ? Number(e.target.value) : "")}
          aria-label="Proveedor para cargar lista" className="rounded-md border border-line bg-panel px-2 py-2 text-sm">
          <option value="">Elegí el proveedor…</option>
          {proveedores.map((p) => <option key={p.id_proveedor} value={p.id_proveedor}>{p.razon_social}</option>)}
        </select>
        <button type="button" disabled={!prov} onClick={() => setAbierto(true)}
          className="rounded-md border border-line bg-panel px-3 py-2 text-sm font-semibold hover:bg-hover disabled:opacity-40">
          Cargar lista del proveedor
        </button>
      </div>
      {abierto && prov && (
        <CargarLista
          proveedor={prov}
          onCerrar={() => setAbierto(false)}
          onListo={() => { setAbierto(false); router.refresh(); }}
        />
      )}
    </>
  );
}
