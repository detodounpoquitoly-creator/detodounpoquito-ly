"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { supabaseBrowser } from "@/lib/supabase/client";
import { btn, btnPrimary, fechaCorta, inputCls } from "./ui";
import NuevoComprobante from "./nuevo-comprobante";
import ListasCarga from "../drive/listas-carga";
import EditarComprobante from "./editar-comprobante";
import BorrarComprobante from "./borrar-comprobante";

interface Proveedor {
  id_proveedor: number;
  razon_social: string;
  cuit: string | null;
  telefono: string | null;
  email: string | null;
  estado: string;
  documento_cta_cte?: string;
  afecta_stock?: boolean;
}

interface FilaCuenta {
  fecha: string;
  tipo: "FACTURA" | "NOTA_CREDITO" | "PAGO";
  concepto: string;
  debe: number;
  haber: number;
  saldo: number;
  id_comprobante?: number;
}

interface CuentaResponse {
  saldo_final: number;
  saldo_guardado?: number | null;
  ajuste?: number;
  ajuste_confirmado?: boolean;
  total: number;
  filas: FilaCuenta[];
}

const esActivo = (estado: string | null | undefined) => (estado ?? "").toLowerCase() === "activo";

const money = (n: number) =>
  n.toLocaleString("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 });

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
  const [editarForm, setEditarForm] = useState({ razon_social: "", cuit: "", telefono: "", email: "", activo: true, documento_cta_cte: "FACTURA", afecta_stock: true });
  const [editarLoading, setEditarLoading] = useState(false);
  const [editarError, setEditarError] = useState<string | null>(null);

  const [cuentaProv, setCuentaProv] = useState<Proveedor | null>(null);
  const [cuenta, setCuenta] = useState<CuentaResponse | null>(null);
  const [cuentaLoading, setCuentaLoading] = useState(false);
  const [cuentaError, setCuentaError] = useState<string | null>(null);

  const [saldos, setSaldos] = useState<Record<number, number>>({});
  const [comprobantePara, setComprobantePara] = useState<{ cuit: string; razon_social: string } | null>(null);
  const [editandoComprobante, setEditandoComprobante] = useState<number | null>(null);
  const [borrandoProv, setBorrandoProv] = useState<Proveedor | null>(null);
  const [borrarLoading, setBorrarLoading] = useState(false);
  const [borrarError, setBorrarError] = useState<string | null>(null);

  // Último saldo de cuenta corriente por proveedor (cuentas_proveedor.saldo_deuda).
  const cargarSaldos = async () => {
    const { data } = await supabaseBrowser().from("cuentas_proveedor").select("id_proveedor, saldo_deuda");
    setSaldos(Object.fromEntries((data ?? []).map((c) => [c.id_proveedor as number, Number(c.saldo_deuda)])));
  };

  const recargar = () => { cargarProveedores(); cargarSaldos(); };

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
    setEditarForm({
      razon_social: p.razon_social,
      cuit: p.cuit || "",
      telefono: p.telefono || "",
      email: p.email || "",
      activo: esActivo(p.estado),
      documento_cta_cte: p.documento_cta_cte || "FACTURA",
      afecta_stock: p.afecta_stock ?? true,
    });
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
      const body: Record<string, string | boolean> = {
        razon_social: editarForm.razon_social,
        cuit: editarForm.cuit,
        telefono: editarForm.telefono,
        email: editarForm.email,
        documento_cta_cte: editarForm.documento_cta_cte,
        afecta_stock: editarForm.afecta_stock,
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

  const confirmarBorrar = async () => {
    if (!borrandoProv) return;
    setBorrarLoading(true);
    setBorrarError(null);
    try {
      const res = await fetch(`/api/admin/proveedores/${borrandoProv.id_proveedor}`, { method: "DELETE" });
      if (!res.ok) {
        const e = await res.json().catch(() => ({}));
        throw new Error(e.error || `Error ${res.status}`);
      }
      setBorrandoProv(null);
      cargarProveedores();
    } catch (err) {
      setBorrarError(err instanceof Error ? err.message : "Error al borrar");
    } finally {
      setBorrarLoading(false);
    }
  };

  const confirmarAjuste = async () => {
    if (!cuentaProv) return;
    try {
      const res = await fetch(`/api/admin/proveedores/${cuentaProv.id_proveedor}/ajuste`, { method: "POST" });
      if (!res.ok) throw new Error(`Error ${res.status}`);
      await abrirCuenta(cuentaProv);
    } catch (err) {
      setCuentaError(err instanceof Error ? err.message : "No se pudo confirmar el ajuste");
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
    recargar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold">Proveedores</h1>
          <p className="text-sm text-muted mt-0.5">Cuenta corriente y datos de cada proveedor</p>
        </div>
        <div className="flex gap-2">
          <button onClick={() => setComprobantePara({ cuit: "", razon_social: "" })} className={btn}>
            + Comprobante manual
          </button>
          <button onClick={() => { setCrearError(null); setShowCrear(true); }} className={btnPrimary}>
            + Nuevo proveedor
          </button>
        </div>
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
      <ListasCarga proveedores={proveedores.map((p) => ({ id_proveedor: p.id_proveedor, razon_social: p.razon_social }))} />
      {(() => {
        const proveedoresFiltrados = proveedores;
        return proveedoresFiltrados.length > 0 ? (
        <div className="rounded-lg border border-line overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-line bg-hover">
                <th className="px-4 py-2.5 text-left text-xs font-semibold text-muted uppercase tracking-wide hidden sm:table-cell">CUIT</th>
                <th className="px-4 py-2.5 text-left text-xs font-semibold text-muted uppercase tracking-wide">Razón social</th>
                <th className="px-4 py-2.5 text-left text-xs font-semibold text-muted uppercase tracking-wide hidden md:table-cell">Saldo CC</th>
                <th className="px-4 py-2.5 text-left text-xs font-semibold text-muted uppercase tracking-wide hidden lg:table-cell">Estado</th>
                <th className="px-4 py-2.5"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {proveedoresFiltrados.map((p) => {
                const saldo = saldos[p.id_proveedor];
                return (
                <tr key={p.id_proveedor} className="hover:bg-hover">
                  <td className="px-4 py-2.5 text-muted hidden sm:table-cell whitespace-nowrap">{p.cuit ?? "—"}</td>
                  <td className="px-4 py-2.5">
                    <Link href={`/panel/ingreso/comprobantes?prov=${p.id_proveedor}`} title="Ver comprobantes del proveedor" className={esActivo(p.estado) ? "font-medium hover:text-accent" : "text-muted italic hover:text-accent"}>
                      {p.razon_social}
                    </Link>
                  </td>
                  <td className="px-4 py-2.5 hidden md:table-cell whitespace-nowrap">
                    {saldo === undefined
                      ? <span className="text-muted">—</span>
                      : <span className={`font-semibold ${saldo > 0 ? "text-red-600" : "text-green-600 dark:text-green-400"}`}>{money(saldo)}</span>}
                  </td>
                  <td className="px-4 py-2.5 hidden lg:table-cell">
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
                    <button onClick={() => { setBorrarError(null); setBorrandoProv(p); }} className={btn + " text-xs text-red-600 dark:text-red-400"}>Borrar</button>
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        ) : (!loading && !error ? (
          <div className="rounded-lg border border-line p-8 text-center text-muted text-sm">Sin resultados</div>
        ) : null);
      })()}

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
              <div>
                <label className="block text-xs font-semibold text-muted mb-1 uppercase tracking-wide">Documento que impacta cuenta corriente</label>
                <select
                  value={editarForm.documento_cta_cte}
                  onChange={(e) => setEditarForm({ ...editarForm, documento_cta_cte: e.target.value })}
                  className={inputCls}
                >
                  <option value="FACTURA">Facturas (remitos no impactan)</option>
                  <option value="REMITO">Remitos (facturas no impactan)</option>
                </select>
              </div>
              <label className="flex items-center justify-between rounded-md border border-line bg-hover px-3 py-2 cursor-pointer">
                <span className="text-sm font-medium">Afecta stock</span>
                <input
                  type="checkbox"
                  checked={editarForm.afecta_stock}
                  onChange={(e) => setEditarForm({ ...editarForm, afecta_stock: e.target.checked })}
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

      {comprobantePara && (
        <NuevoComprobante inicial={comprobantePara} onCerrar={() => setComprobantePara(null)} onListo={recargar} />
      )}
      {/* Modal: Confirmar borrar proveedor */}
      {borrandoProv && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="rounded-lg border border-line bg-panel p-6 w-full max-w-sm shadow-xl">
            <h2 className="text-lg font-bold mb-2">¿Borrar proveedor?</h2>
            <p className="text-sm text-muted mb-4">
              Se eliminará <span className="font-semibold text-foreground">{borrandoProv.razon_social}</span> permanentemente. Solo es posible si no tiene comprobantes asociados.
            </p>
            {borrarError && (
              <p className="mb-3 rounded-md border border-red-500/30 bg-red-500/5 p-2 text-sm text-red-600">{borrarError}</p>
            )}
            <div className="flex gap-2">
              <button onClick={() => setBorrandoProv(null)} className={btn + " flex-1"}>Cancelar</button>
              <button onClick={confirmarBorrar} disabled={borrarLoading} className="flex-1 rounded-md bg-red-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50">
                {borrarLoading ? "Borrando…" : "Sí, borrar"}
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
                    {cuenta.total} comprobantes · Saldo del libro:{" "}
                    <span className={`font-bold ${cuenta.saldo_final > 0 ? "text-red-600" : "text-green-600 dark:text-green-400"}`}>
                      {money(cuenta.saldo_final)}
                    </span>
                  </p>
                )}
                {cuenta && cuenta.saldo_guardado != null && (
                  <p className="text-sm text-muted mt-0.5">
                    Saldo guardado (con tus ajustes): <span className="font-bold">{money(cuenta.saldo_guardado)}</span>
                    {" · "}Ajuste: <span className="font-bold">{money(cuenta.ajuste ?? 0)}</span>
                    {Math.abs(cuenta.ajuste ?? 0) >= 0.5 && (
                      cuenta.ajuste_confirmado
                        ? <span className="ml-2 rounded-full bg-green-500/10 px-2 py-0.5 text-xs text-green-600 dark:text-green-400">confirmado</span>
                        : <>
                            <span className="ml-2 rounded-full bg-amber-500/10 px-2 py-0.5 text-xs text-amber-600">a confirmar</span>
                            <button onClick={confirmarAjuste} className={btn + " ml-2 text-xs"}>Confirmar ajuste</button>
                          </>
                    )}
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
                      <th className="px-3 py-2"></th>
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
                        <td className="px-3 py-2 text-right">
                          {f.id_comprobante && (
                            <span className="inline-flex items-start justify-end gap-1">
                              <button
                                onClick={() => setEditandoComprobante(f.id_comprobante!)}
                                className={btn + " text-xs"}
                              >
                                Editar
                              </button>
                              <BorrarComprobante id={f.id_comprobante} onListo={() => { abrirCuenta(cuentaProv!); recargar(); }} />
                            </span>
                          )}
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

      {/* Va después del modal Cuenta: se abre desde ahí y tiene que quedar encima (misma capa z-50). */}
      {editandoComprobante && (
        <EditarComprobante idComprobante={editandoComprobante} onCerrar={() => setEditandoComprobante(null)} onListo={recargar} />
      )}
    </div>
  );
}
