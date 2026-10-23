"use client";

import { useState, useEffect } from "react";

interface Proveedor {
  id_proveedor: number;
  razon_social: string;
  cuit: string | null;
  telefono: string | null;
  email: string | null;
  estado: string;
}

interface FilaCuenta {
  fecha: string;
  tipo: "FACTURA" | "NOTA_CREDITO" | "PAGO";
  concepto: string;
  debe: number;
  haber: number;
  saldo: number;
}

interface CuentaResponse {
  saldo_final: number;
  total: number;
  filas: FilaCuenta[];
}

const esActivo = (estado: string | null | undefined) => (estado ?? "").toLowerCase() === "activo";

const money = (n: number) =>
  n.toLocaleString("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 });

const fechaCorta = (f: string) => {
  const [y, m, d] = (f || "").slice(0, 10).split("-");
  return y && m && d ? `${d}/${m}/${y}` : "—";
};

const inputCls =
  "w-full rounded-md border border-line bg-panel px-3 py-2 text-sm outline-none focus:border-accent";
const btn = "rounded-md border border-line px-3 py-1.5 text-sm font-medium hover:bg-hover disabled:opacity-50";
const btnPrimary = "rounded-md border border-accent bg-accent px-3 py-1.5 text-sm font-medium text-white hover:bg-accent/90 disabled:opacity-50";

export default function ProveedoresPage() {
  const [proveedores, setProveedores] = useState<Proveedor[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filtros, setFiltros] = useState({ nombre: "", estado: "todos" });

  const [showCrear, setShowCrear] = useState(false);
  const [crearForm, setCrearForm] = useState({ razon_social: "", cuit: "", email: "", telefono: "" });
  const [crearLoading, setCrearLoading] = useState(false);
  const [crearError, setCrearError] = useState<string | null>(null);

  const [showEditar, setShowEditar] = useState(false);
  const [editarOriginal, setEditarOriginal] = useState<Proveedor | null>(null);
  const [editarForm, setEditarForm] = useState({ razon_social: "", cuit: "", telefono: "", email: "", activo: true });
  const [editarLoading, setEditarLoading] = useState(false);
  const [editarError, setEditarError] = useState<string | null>(null);

  const [cuentaProv, setCuentaProv] = useState<Proveedor | null>(null);
  const [cuenta, setCuenta] = useState<CuentaResponse | null>(null);
  const [cuentaLoading, setCuentaLoading] = useState(false);
  const [cuentaError, setCuentaError] = useState<string | null>(null);

  const cargarProveedores = async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (filtros.nombre) params.append("nombre", filtros.nombre);
      if (filtros.estado !== "todos") params.append("estado", filtros.estado);
      params.append("limit", "200");
      const res = await fetch(`/api/admin/proveedores?${params.toString()}`);
      if (!res.ok) throw new Error(`Error ${res.status}`);
      const data = await res.json();
      setProveedores(data.proveedores);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error desconocido");
    } finally {
      setLoading(false);
    }
  };

  const crearProveedor = async () => {
    if (!crearForm.razon_social || !crearForm.cuit) {
      setCrearError("Nombre y CUIT requeridos");
      return;
    }
    setCrearLoading(true);
    setCrearError(null);
    try {
      const res = await fetch("/api/admin/proveedores/crear", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(crearForm),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || `Error ${res.status}`);
      }
      setShowCrear(false);
      setCrearForm({ razon_social: "", cuit: "", email: "", telefono: "" });
      cargarProveedores();
    } catch (err) {
      setCrearError(err instanceof Error ? err.message : "Error al crear");
    } finally {
      setCrearLoading(false);
    }
  };

  const abrirEditar = (p: Proveedor) => {
    setEditarOriginal(p);
    setEditarForm({ razon_social: p.razon_social, cuit: p.cuit || "", telefono: p.telefono || "", email: p.email || "", activo: esActivo(p.estado) });
    setEditarError(null);
    setShowEditar(true);
  };

  const guardarEdicion = async () => {
    if (!editarOriginal) return;
    if (!editarForm.razon_social.trim() || !editarForm.cuit.trim()) {
      setEditarError("Nombre y CUIT requeridos");
      return;
    }
    setEditarLoading(true);
    setEditarError(null);
    try {
      const body: Record<string, string> = {
        razon_social: editarForm.razon_social,
        cuit: editarForm.cuit,
        telefono: editarForm.telefono,
        email: editarForm.email,
      };
      if (editarForm.activo !== esActivo(editarOriginal.estado)) {
        body.estado = editarForm.activo ? "activo" : "inactivo";
      }
      const res = await fetch(`/api/admin/proveedores/${editarOriginal.id_proveedor}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || `Error ${res.status}`);
      }
      setShowEditar(false);
      cargarProveedores();
    } catch (err) {
      setEditarError(err instanceof Error ? err.message : "Error al guardar");
    } finally {
      setEditarLoading(false);
    }
  };

  const abrirCuenta = async (p: Proveedor) => {
    setCuentaProv(p);
    setCuenta(null);
    setCuentaError(null);
    setCuentaLoading(true);
    try {
      const res = await fetch(`/api/admin/proveedores/${p.id_proveedor}/cuenta`);
      if (!res.ok) throw new Error(`Error ${res.status}`);
      setCuenta(await res.json());
    } catch (err) {
      setCuentaError(err instanceof Error ? err.message : "Error al cargar la cuenta");
    } finally {
      setCuentaLoading(false);
    }
  };

  useEffect(() => {
    cargarProveedores();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold">Proveedores</h1>
          <p className="text-sm text-muted mt-0.5">Cuenta corriente y datos de cada proveedor</p>
        </div>
        <button onClick={() => { setCrearError(null); setShowCrear(true); }} className={btnPrimary}>
          + Nuevo proveedor
        </button>
      </div>

      {/* Filtros */}
      <div className="flex flex-wrap gap-2 items-center">
        <input
          type="text"
          value={filtros.nombre}
          onChange={(e) => setFiltros({ ...filtros, nombre: e.target.value })}
          onKeyDown={(e) => e.key === "Enter" && cargarProveedores()}
          placeholder="Filtrar por nombre…"
          className={inputCls + " max-w-64"}
        />
        <select
          value={filtros.estado}
          onChange={(e) => setFiltros({ ...filtros, estado: e.target.value })}
          className={inputCls + " max-w-40"}
        >
          <option value="todos">Todos</option>
          <option value="activo">Activos</option>
          <option value="inactivo">Inactivos</option>
        </select>
        <button onClick={cargarProveedores} disabled={loading} className={btn}>
          {loading ? "Filtrando…" : "Filtrar"}
        </button>
      </div>

      {error && (
        <div className="rounded-md border border-red-500/30 bg-red-500/5 p-3 text-sm text-red-600">{error}</div>
      )}

      {/* Lista */}
      {proveedores.length > 0 ? (
        <div className="rounded-lg border border-line overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-line bg-hover">
                <th className="px-4 py-2.5 text-left text-xs font-semibold text-muted uppercase tracking-wide">Proveedor</th>
                <th className="px-4 py-2.5 text-left text-xs font-semibold text-muted uppercase tracking-wide hidden sm:table-cell">CUIT</th>
                <th className="px-4 py-2.5 text-left text-xs font-semibold text-muted uppercase tracking-wide hidden md:table-cell">Estado</th>
                <th className="px-4 py-2.5 w-32"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {proveedores.map((p) => (
                <tr key={p.id_proveedor} className="hover:bg-hover">
                  <td className="px-4 py-2.5">
                    <span className={esActivo(p.estado) ? "font-medium" : "text-muted italic"}>
                      {p.razon_social}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-muted hidden sm:table-cell">{p.cuit ?? "—"}</td>
                  <td className="px-4 py-2.5 hidden md:table-cell">
                    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                      esActivo(p.estado)
                        ? "bg-green-500/10 text-green-600 dark:text-green-400"
                        : "bg-line text-muted"
                    }`}>
                      {esActivo(p.estado) ? "Activo" : "Inactivo"}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-right space-x-2 whitespace-nowrap">
                    <button onClick={() => abrirCuenta(p)} className={btn + " text-xs"}>Cuenta</button>
                    <button onClick={() => abrirEditar(p)} className={btn + " text-xs"}>Editar</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : !loading && !error ? (
        <div className="rounded-lg border border-line p-8 text-center text-muted text-sm">
          Sin resultados
        </div>
      ) : null}

      {/* Modal: Nuevo proveedor */}
      {showCrear && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="rounded-lg border border-line bg-panel p-6 w-full max-w-md shadow-xl">
            <h2 className="text-lg font-bold mb-4">Nuevo proveedor</h2>
            {crearError && (
              <p className="mb-3 rounded-md border border-red-500/30 bg-red-500/5 p-2 text-sm text-red-600">{crearError}</p>
            )}
            <div className="space-y-3">
              {([["razon_social", "Razón social"], ["cuit", "CUIT"], ["telefono", "Teléfono"], ["email", "Email"]] as const).map(([campo, label]) => (
                <div key={campo}>
                  <label className="block text-xs font-semibold text-muted mb-1 uppercase tracking-wide">{label}</label>
                  <input
                    type={campo === "email" ? "email" : "text"}
                    value={crearForm[campo]}
                    onChange={(e) => setCrearForm({ ...crearForm, [campo]: e.target.value })}
                    className={inputCls}
                  />
                </div>
              ))}
            </div>
            <div className="flex gap-2 mt-5">
              <button onClick={() => setShowCrear(false)} className={btn + " flex-1"}>Cancelar</button>
              <button onClick={crearProveedor} disabled={crearLoading} className={btnPrimary + " flex-1"}>
                {crearLoading ? "Creando…" : "Crear"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Editar */}
      {showEditar && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="rounded-lg border border-line bg-panel p-6 w-full max-w-md shadow-xl">
            <h2 className="text-lg font-bold mb-4">Editar proveedor</h2>
            {editarError && (
              <p className="mb-3 rounded-md border border-red-500/30 bg-red-500/5 p-2 text-sm text-red-600">{editarError}</p>
            )}
            <div className="space-y-3">
              <label className="flex items-center justify-between rounded-md border border-line bg-hover px-3 py-2 cursor-pointer">
                <span className="text-sm font-medium">{editarForm.activo ? "Activo" : "Inactivo"}</span>
                <input
                  type="checkbox"
                  checked={editarForm.activo}
                  onChange={(e) => setEditarForm({ ...editarForm, activo: e.target.checked })}
                  className="accent-accent size-4"
                />
              </label>
              {([["razon_social", "Razón social"], ["cuit", "CUIT"], ["telefono", "Teléfono"], ["email", "Email"]] as const).map(([campo, label]) => (
                <div key={campo}>
                  <label className="block text-xs font-semibold text-muted mb-1 uppercase tracking-wide">{label}</label>
                  <input
                    type={campo === "email" ? "email" : "text"}
                    value={editarForm[campo]}
                    onChange={(e) => setEditarForm({ ...editarForm, [campo]: e.target.value })}
                    className={inputCls}
                  />
                </div>
              ))}
            </div>
            <div className="flex gap-2 mt-5">
              <button onClick={() => setShowEditar(false)} className={btn + " flex-1"}>Cancelar</button>
              <button onClick={guardarEdicion} disabled={editarLoading} className={btnPrimary + " flex-1"}>
                {editarLoading ? "Guardando…" : "Guardar"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Cuenta corriente */}
      {cuentaProv && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="rounded-lg border border-line bg-panel p-6 w-full max-w-5xl max-h-[88vh] flex flex-col shadow-xl">
            <div className="flex items-start justify-between gap-4 mb-4">
              <div>
                <h2 className="text-lg font-bold">Cuenta · {cuentaProv.razon_social}</h2>
                {cuenta && (
                  <p className="text-sm text-muted mt-0.5">
                    {cuenta.total} comprobantes · Saldo:{" "}
                    <span className={`font-bold ${cuenta.saldo_final > 0 ? "text-red-600" : "text-green-600 dark:text-green-400"}`}>
                      {money(cuenta.saldo_final)}
                    </span>
                  </p>
                )}
              </div>
              <button onClick={() => setCuentaProv(null)} className={btn + " shrink-0"}>Cerrar</button>
            </div>

            <div className="overflow-y-auto flex-1">
              {cuentaLoading && <p className="text-sm text-muted">Cargando…</p>}
              {cuentaError && (
                <p className="rounded-md border border-red-500/30 bg-red-500/5 p-2 text-sm text-red-600">{cuentaError}</p>
              )}
              {cuenta && cuenta.filas.length === 0 && (
                <p className="text-sm text-muted">Sin comprobantes para este proveedor.</p>
              )}
              {cuenta && cuenta.filas.length > 0 && (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-line">
                      <th className="px-3 py-2 text-left text-xs font-semibold text-muted">Fecha</th>
                      <th className="px-3 py-2 text-left text-xs font-semibold text-muted">Comprobante</th>
                      <th className="px-3 py-2 text-right text-xs font-semibold text-muted">Debe</th>
                      <th className="px-3 py-2 text-right text-xs font-semibold text-muted">Haber</th>
                      <th className="px-3 py-2 text-right text-xs font-semibold text-muted">Saldo</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {[...cuenta.filas].reverse().map((f, i) => (
                      <tr key={i} className="hover:bg-hover">
                        <td className="px-3 py-2 whitespace-nowrap text-muted">{fechaCorta(f.fecha)}</td>
                        <td className="px-3 py-2">{f.concepto}</td>
                        <td className="px-3 py-2 text-right">{f.debe > 0 ? money(f.debe) : ""}</td>
                        <td className="px-3 py-2 text-right text-green-600 dark:text-green-400">
                          {f.haber > 0 ? money(f.haber) : ""}
                        </td>
                        <td className={`px-3 py-2 text-right font-semibold ${f.saldo > 0 ? "text-red-600" : "text-green-600 dark:text-green-400"}`}>
                          {money(f.saldo)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
