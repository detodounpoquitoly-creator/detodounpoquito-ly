"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

type Prov = { id_proveedor: number; razon_social: string };

export default function CargaDocumentos({ proveedores }: { proveedores: Prov[] }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [prov, setProv] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  function elegir(f: File | null) {
    setMsg("");
    setFile(f);
    if (preview) URL.revokeObjectURL(preview);
    setPreview(f && f.type.startsWith("image/") ? URL.createObjectURL(f) : null);
  }

  function descartar() {
    elegir(null);
    if (inputRef.current) inputRef.current.value = "";
  }

  async function crearBorrador() {
    if (!prov) return setMsg("Elegí el proveedor.");
    if (!file) return setMsg("Sacá la foto o elegí el archivo.");
    setBusy(true); setMsg("");
    try {
      const fd = new FormData();
      fd.append("archivo", file);
      const up = await fetch("/api/admin/comprobantes/subir", { method: "POST", body: fd });
      const upData = await up.json().catch(() => ({}));
      if (!up.ok) { setMsg(upData.error ?? "No se pudo subir el archivo"); return; }

      const r = await fetch("/api/admin/comprobantes/borrador", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id_proveedor: Number(prov), imagen_path: upData.path }),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) { setMsg(data.error ?? "No se pudo crear el borrador"); return; }
      router.push(`/panel/ingreso/revision/${data.id_comprobante}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4 rounded-xl border border-line bg-panel p-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm">
          Proveedor
          <select value={prov} onChange={(e) => setProv(e.target.value)} className="mt-1 w-full rounded-lg border border-line bg-panel px-3 py-2">
            <option value="">Elegí el proveedor</option>
            {proveedores.map((p) => <option key={p.id_proveedor} value={p.id_proveedor}>{p.razon_social}</option>)}
          </select>
        </label>
        <div className="flex items-end gap-2">
          <input ref={inputRef} type="file" accept="image/*,application/pdf" capture="environment" className="hidden"
            onChange={(e) => elegir(e.target.files?.[0] ?? null)} />
          <button type="button" onClick={() => inputRef.current?.click()} className="rounded-lg border border-line px-4 py-2 text-sm font-semibold">
            Abrir cámara / elegir archivo
          </button>
          {file && <button type="button" onClick={descartar} className="rounded-lg border border-line px-4 py-2 text-sm">Descartar</button>}
        </div>
      </div>

      {preview && (
        <div className="rounded-lg border border-line p-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={preview} alt="Vista previa" className="mx-auto max-h-80 rounded" />
        </div>
      )}
      {file && !preview && <p className="text-sm text-muted">Archivo: {file.name} ({(file.size / 1024 / 1024).toFixed(1)} MB)</p>}

      <div className="flex flex-wrap items-center gap-3">
        <button onClick={crearBorrador} disabled={busy} className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white disabled:opacity-40">
          {busy ? "Subiendo…" : "Crear borrador y completar"}
        </button>
        <span className="text-xs text-muted">Después completás tipo, número, fecha, totales e ítems, y aprobás.</span>
      </div>
      {msg && <p className="text-sm font-semibold text-accent">{msg}</p>}
    </div>
  );
}
