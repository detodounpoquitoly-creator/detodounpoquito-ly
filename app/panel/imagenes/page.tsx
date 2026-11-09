"use client";
import { useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";

const sb = supabaseBrowser();
type Fila = { id_producto: number; nombre: string; imagen_url: string | null; imagen_url_opcion: string };
const btn = "rounded-md border border-line px-3 py-1 text-sm hover:bg-hover";

export default function ImagenesPage() {
  const [filas, setFilas] = useState<Fila[]>([]);
  const [msg, setMsg] = useState("");
  const [cargando, setCargando] = useState(true);

  async function cargar() {
    setCargando(true);
    const r = await sb
      .from("productos")
      .select("id_producto,nombre,imagen_url,imagen_url_opcion")
      .not("imagen_url_opcion", "is", null)
      .neq("imagen_url_opcion", "")
      .order("nombre")
      .limit(500);
    setCargando(false);
    if (r.error) return setMsg(r.error.message);
    setFilas((r.data ?? []) as Fila[]);
  }
  useEffect(() => { cargar(); }, []);

  // Confirmar: pasa la candidata a imagen_url y limpia la candidata. Solo afecta filas con candidata.
  async function confirmar(f: Fila) {
    const r = await sb
      .from("productos")
      .update({ imagen_url: f.imagen_url_opcion, imagen_url_opcion: null })
      .eq("id_producto", f.id_producto);
    if (r.error) return setMsg(r.error.message);
    setMsg(`Confirmada imagen de ${f.nombre}.`);
    cargar();
  }

  // Descartar: solo limpia la candidata; imagen_url no se toca.
  async function descartar(f: Fila) {
    const r = await sb.from("productos").update({ imagen_url_opcion: null }).eq("id_producto", f.id_producto);
    if (r.error) return setMsg(r.error.message);
    setMsg(`Descartada candidata de ${f.nombre}.`);
    cargar();
  }

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Confirmar imágenes</h1>
      <p className="text-sm opacity-70">Candidatas pendientes de revisión. Confirmar copia la imagen al producto; descartar solo quita la candidata.</p>
      {msg && <p className="text-sm">{msg}</p>}
      {cargando ? (
        <p className="text-sm opacity-70">Cargando…</p>
      ) : filas.length === 0 ? (
        <p className="text-sm opacity-70">No hay candidatas pendientes.</p>
      ) : (
        <div className="overflow-x-auto rounded-md border border-line bg-panel">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-line text-left">
                <th className="p-2">Producto</th>
                <th className="p-2">Actual</th>
                <th className="p-2">Candidata</th>
                <th className="p-2"></th>
              </tr>
            </thead>
            <tbody>
              {filas.map((f) => (
                <tr key={f.id_producto} className="border-b border-line">
                  <td className="p-2">{f.nombre}</td>
                  <td className="p-2">{f.imagen_url ? <img src={f.imagen_url} alt="" className="h-12 w-12 object-contain" /> : "—"}</td>
                  <td className="p-2"><img src={f.imagen_url_opcion} alt="" className="h-12 w-12 object-contain" /></td>
                  <td className="p-2 space-x-2 whitespace-nowrap">
                    <button className={btn} onClick={() => confirmar(f)}>Confirmar</button>
                    <button className={btn} onClick={() => descartar(f)}>Descartar</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
