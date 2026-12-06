"use client";
import { useEffect, useState, useMemo } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";

const sb = supabaseBrowser();

type Proveedor = {
  id_proveedor: number;
  razon_social: string;
  cuit: string | null;
  saldo_deuda?: number;
};

type ItemCompra = {
  id_item: number;
  id_producto: number | null;
  codigo_proveedor: string;
  descripcion_original: string;
  cantidad: number;
  precio_unitario: number;
  importe: number;
  estado_coincidencia: string;
};

type ComprobanteMeta = {
  id_comprobante: number;
  id_proveedor: number;
  tipo_comprobante: string;
  numero_comprobante: string;
  fecha_comprobante: string;
  subtotal: number;
  total_iva: number;
  total_percepciones: number;
  total_comprobante: number;
  estado: string;
  imputa_cta_cte: boolean;
  imputa_stock: boolean;
  items: ItemCompra[];
};

// Impacto por comprobante. Arranca con la regla proveedor + tipo (regla_impacto_proveedor.accion_*, vía trigger).
type Impacto = { cta: boolean; stock: boolean };

const input = "w-full rounded-md border border-line bg-panel px-3 py-2 text-sm outline-none focus:border-accent";
const btn = "rounded-md border border-line px-3 py-2 text-sm hover:bg-hover";

export default function ComprobantesRecibidos({
  rol,
  permisos,
  proveedores: proveedoresIniciales,
  usuario,
}: {
  rol: string;
  permisos: string[];
  proveedores: { id_proveedor: number; razon_social: string; cuit: string }[];
  usuario: string;
}) {
  const [tab, setTab] = useState<"revision" | "procesados" | "saldos">("revision");
  const [proveedores, setProveedores] = useState<Proveedor[]>([]);
  const [comprobantesRevision, setComprobantesRevision] = useState<ComprobanteMeta[]>([]);
  const [comprobantesProcesados, setComprobantesProcesados] = useState<ComprobanteMeta[]>([]);
  const [filtroTipo, setFiltroTipo] = useState("");
  const [filtroProveedor, setFiltroProveedor] = useState(0);
  const [msg, setMsg] = useState("");
  const [cargando, setCargando] = useState(false);
  const [expandido, setExpandido] = useState<number | null>(null);
  const [impactoEditado, setImpactoEditado] = useState<Record<number, Impacto>>({});

  const impactoDe = (c: ComprobanteMeta): Impacto => impactoEditado[c.id_comprobante] ?? { cta: c.imputa_cta_cte, stock: c.imputa_stock };

  // Ly: el efecto se guarda apenas lo cambias (PUT al comprobante), no recien al procesar:
  // antes se perdia si salias o cambiaba la pantalla antes de aprobar.
  async function cambiarImpacto(c: ComprobanteMeta, campo: "cta" | "stock", valor: boolean) {
    if (!puedeProcesar) return setMsg("No tenés permiso para cambiar los efectos.");
    setImpactoEditado((prev) => ({ ...prev, [c.id_comprobante]: { ...impactoDe(c), [campo]: valor } }));
    const imp = { ...impactoDe(c), [campo]: valor };
    try {
      const r = await fetch(`/api/admin/comprobantes/${c.id_comprobante}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imputa_cta_cte: imp.cta, imputa_stock: imp.stock }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error ?? `Error ${r.status}`);
      setMsg(`Efecto de ${c.numero_comprobante} guardado.`);
      await cargarComprobantes();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    }
  }

  const puedeProcesar = ["compras.crear", "compras.editar"].some((p) => permisos.includes(p)) || rol === "administrador";

  useEffect(() => {
    cargarProveedores();
  }, []);

  useEffect(() => {
    if (tab === "revision" || tab === "procesados") cargarComprobantes();
    if (tab === "saldos") cargarSaldos();
  }, [tab]);

  async function cargarProveedores() {
    const { data, error } = await sb.from("proveedores").select("*").order("razon_social");
    if (error) return setMsg(error.message);
    if (data) setProveedores(data as Proveedor[]);
  }

  async function cargarSaldos() {
    const { data, error } = await sb
      .from("cuentas_proveedor")
      .select("id_proveedor, saldo_deuda")
      .then(async (res) => {
        if (res.error) return res;
        const saldos = new Map(res.data?.map((s: { id_proveedor: number; saldo_deuda: number | string }) => [s.id_proveedor, Number(s.saldo_deuda)]) ?? []);
        const provs = proveedores.map((p) => ({
          ...p,
          saldo_deuda: saldos.get(p.id_proveedor) ?? 0,
        }));
        return { data: provs, error: null };
      });

    if (error) return setMsg(error.message);
    if (data) setProveedores(data);
  }

  async function cargarComprobantes() {
    const { data, error } = await sb
      .from("comprobantes_compra")
      .select("*")
      .order("fecha_comprobante", { ascending: false })
      .order("numero_comprobante", { ascending: false })
      .limit(100);

    if (error) return setMsg(error.message);
    if (data) {
      const conItems = await Promise.all(
        data.map(async (c) => {
          const items = await sb.from("items_compra").select("*").eq("id_comprobante", c.id_comprobante);
          return {
            ...c,
            items: items.data ?? [],
          };
        })
      );

      // Pendientes = todavía sin aprobar. Aprobados = salieron de revisión (resolver_comprobante los pasa a APROBADO).
      const pendiente = (c: { estado: string }) => c.estado === "CARGADO" || c.estado === "REVISAR";
      const revision = conItems.filter((c) => pendiente(c));
      const procesados = conItems.filter((c) => !pendiente(c));
      setComprobantesRevision(revision);
      setComprobantesProcesados(procesados);
    }
  }

  const procesarComprobante = async (comprobante: ComprobanteMeta) => {
    if (!puedeProcesar) return setMsg("No tenés permiso para procesar comprobantes.");

    setCargando(true);
    try {
      const imp = impactoDe(comprobante);
      // Aprobar único (/aprobar → aprobar_comprobante): cuenta, stock y costo según la regla del proveedor.
      const r = await fetch(`/api/admin/comprobantes/${comprobante.id_comprobante}/aprobar`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ aprobar: true }),
      });
      if (!r.ok) throw new Error(((await r.json().catch(() => ({}))) as { error?: string }).error ?? "Error al aprobar");

      setMsg(
        imp.cta
          ? `✅ Comprobante aprobado. ${imp.stock ? "Impacta stock y " : ""}cuenta corriente registrada.`
          : `✅ Comprobante aprobado sin impacto en cuenta corriente${imp.stock ? " (impacta stock)" : ""}.`
      );
      setExpandido(null);
      cargarComprobantes();
      cargarSaldos();
    } catch (e) {
      setMsg(`Error: ${e instanceof Error ? e.message : "desconocido"}`);
    } finally {
      setCargando(false);
    }
  };

  const filtrados = (lista: ComprobanteMeta[]) =>
    lista.filter(
      (c) =>
        (!filtroTipo || c.tipo_comprobante === filtroTipo) &&
        (!filtroProveedor || c.id_proveedor === filtroProveedor)
    );

  const getEstadoItem = (item: ItemCompra) => {
    if (item.estado_coincidencia === "CREAR_NUEVO") return { emoji: "🚫", label: "Descuento/Bonif", color: "text-muted" };
    if (item.id_producto && item.estado_coincidencia === "MANUAL") return { emoji: "✅", label: "Vinculado (Manual)", color: "text-neutral-600" };
    if (item.id_producto && item.estado_coincidencia === "COINCIDE") return { emoji: "✅", label: "Vinculado", color: "text-neutral-600" };
    return { emoji: "⚠️", label: "Pendiente vincular", color: "text-neutral-600" };
  };

  const tiposComprobante = useMemo(
    () => [...new Set([...comprobantesRevision, ...comprobantesProcesados].map((c) => c.tipo_comprobante))].sort(),
    [comprobantesRevision, comprobantesProcesados]
  );

  return (
    <div className="space-y-4">
      {msg && <div className="rounded-md border border-line bg-panel p-2 text-sm text-muted">{msg}</div>}

      <div className="flex gap-2 border-b border-line">
        <button
          className={`px-4 py-2 font-semibold ${tab === "revision" ? "border-b-2 border-accent text-accent" : "text-muted"}`}
          onClick={() => setTab("revision")}
        >
          En Revisión ({comprobantesRevision.length})
        </button>
        <button
          className={`px-4 py-2 font-semibold ${tab === "procesados" ? "border-b-2 border-accent text-accent" : "text-muted"}`}
          onClick={() => setTab("procesados")}
        >
          Procesados ({comprobantesProcesados.length})
        </button>
        <button
          className={`px-4 py-2 font-semibold ${tab === "saldos" ? "border-b-2 border-accent text-accent" : "text-muted"}`}
          onClick={() => setTab("saldos")}
        >
          Saldos Proveedores
        </button>
      </div>

      {tab !== "saldos" && (
        <div className="flex flex-wrap gap-3">
          <div className="flex-1 min-w-48">
            <label className="text-xs text-muted">Tipo comprobante</label>
            <select
              className={input}
              value={filtroTipo}
              onChange={(e) => setFiltroTipo(e.target.value)}
            >
              <option value="">Todos</option>
              {tiposComprobante.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
          <div className="flex-1 min-w-48">
            <label className="text-xs text-muted">Proveedor</label>
            <select
              className={input}
              value={filtroProveedor}
              onChange={(e) => setFiltroProveedor(Number(e.target.value))}
            >
              <option value={0}>Todos</option>
              {proveedores.map((p) => (
                <option key={p.id_proveedor} value={p.id_proveedor}>
                  {p.razon_social}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      {tab !== "saldos" && (
        <div className="space-y-2">
          {filtrados(tab === "revision" ? comprobantesRevision : comprobantesProcesados).length === 0 ? (
            <div className="text-center text-muted text-sm p-4">
              {tab === "revision" ? "No hay comprobantes en revisión" : "No hay comprobantes procesados"}
            </div>
          ) : (
            filtrados(tab === "revision" ? comprobantesRevision : comprobantesProcesados).map((c) => {
              const proveedor = proveedores.find((p) => p.id_proveedor === c.id_proveedor);
              const isExpanded = expandido === c.id_comprobante;

              return (
                <div
                  key={c.id_comprobante}
                  className="rounded-md border border-line bg-panel p-3 space-y-2 hover:bg-hover/50 transition"
                >
                  <div
                    className="cursor-pointer flex justify-between items-start"
                    onClick={() => setExpandido(isExpanded ? null : c.id_comprobante)}
                  >
                    <div>
                      <div className="font-semibold text-sm">
                        {c.tipo_comprobante} · {c.numero_comprobante}
                      </div>
                      <div className="text-xs text-muted">
                        {proveedor?.razon_social} · {c.fecha_comprobante}
                        {proveedor?.cuit && ` · CUIT: ${proveedor.cuit}`}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="font-semibold">${c.total_comprobante.toLocaleString("es-AR")}</div>
                      <div className="text-xs text-muted">{c.items.length} items</div>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="space-y-3 border-t border-line pt-3 mt-3">
                      <div>
                        <h4 className="text-xs font-semibold text-muted mb-2">Ingresos (Items)</h4>
                        <div className="space-y-1 max-h-48 overflow-y-auto">
                          {c.items.length === 0 ? (
                            <div className="text-xs text-muted">Sin items</div>
                          ) : (
                            c.items.map((item) => {
                              const estado = getEstadoItem(item);
                              return (
                                <div
                                  key={item.id_item}
                                  className={`text-xs p-2 rounded border border-line/50 ${estado.color}`}
                                >
                                  <div className="flex justify-between">
                                    <span className="font-semibold">{item.descripcion_original}</span>
                                    <span>{estado.emoji}</span>
                                  </div>
                                  <div className="text-muted text-xs mt-1">
                                  <div className="text-muted text-xs mt-1">
                                    Código: {item.codigo_proveedor} · Cantidad: {item.cantidad} ·  · Total: 
                                  </div>
                                  </div>
                                  <div className="text-xs mt-1">{estado.label}</div>
                                </div>
                              );
                            })
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-4 gap-2 text-xs bg-hover/30 p-2 rounded">
                        <div>
                          <div className="text-muted">Subtotal</div>
                          <div className="font-semibold">${c.subtotal.toLocaleString("es-AR")}</div>
                        </div>
                        <div>
                          <div className="text-muted">IVA</div>
                          <div className="font-semibold">${c.total_iva.toLocaleString("es-AR")}</div>
                        </div>
                        <div>
                          <div className="text-muted">Percepciones</div>
                          <div className="font-semibold">${c.total_percepciones.toLocaleString("es-AR")}</div>
                        </div>
                        <div>
                          <div className="text-muted">Total</div>
                          <div className="font-semibold">${c.total_comprobante.toLocaleString("es-AR")}</div>
                        </div>
                      </div>

                      {tab === "revision" && puedeProcesar && (
                        <div className="space-y-2 rounded border border-line/60 p-2">
                          <div className="text-xs text-muted">
                            Impacto (por defecto según el proveedor; podés cambiarlo para este comprobante):
                          </div>
                          <div className="flex flex-wrap gap-4 text-sm">
                            <label className="flex items-center gap-2">
                              <input
                                type="checkbox"
                                className="accent-accent size-4"
                                checked={impactoDe(c).cta}
                                onChange={(e) => cambiarImpacto(c, "cta", e.target.checked)}
                              />
                              Cuenta corriente
                            </label>
                            <label className="flex items-center gap-2">
                              <input
                                type="checkbox"
                                className="accent-accent size-4"
                                checked={impactoDe(c).stock}
                                onChange={(e) => cambiarImpacto(c, "stock", e.target.checked)}
                              />
                              Stock
                            </label>
                          </div>
                          <button
                            className={btn + " w-full !border-accent !bg-accent !text-accent-fg"}
                            onClick={() => procesarComprobante(c)}
                            disabled={cargando}
                          >
                            {cargando ? "Aprobando..." : "Aprobar y aplicar impacto"}
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {tab === "saldos" && (
        <div className="rounded-md border border-line overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-hover">
              <tr>
                <th className="p-2 text-left">Proveedor</th>
                <th className="p-2 text-right">CUIT</th>
                <th className="p-2 text-right">Saldo Deuda</th>
                <th className="p-2 text-right">Comprobantes</th>
                <th className="p-2 text-right">Pagos</th>
              </tr>
            </thead>
            <tbody>
              {proveedores
                .filter((p) => p.saldo_deuda !== undefined && (p.saldo_deuda ?? 0) !== 0)
                .sort((a, b) => (b.saldo_deuda ?? 0) - (a.saldo_deuda ?? 0))
                .map((p) => {
                  const comprobantesProv = [
                    ...comprobantesRevision,
                    ...comprobantesProcesados,
                  ].filter((c) => c.id_proveedor === p.id_proveedor).length;
                  const saldo = p.saldo_deuda ?? 0;
                  return (
                    <tr key={p.id_proveedor} className="border-t border-line hover:bg-hover">
                      <td className="p-2 font-semibold">{p.razon_social}</td>
                      <td className="p-2 text-right text-muted text-xs">{p.cuit || "—"}</td>
                      <td className={`p-2 text-right font-semibold ${saldo > 0 ? "text-neutral-600" : saldo < 0 ? "text-neutral-600" : ""}`}>
                        ${saldo.toLocaleString("es-AR")}
                      </td>
                      <td className="p-2 text-right text-muted">{comprobantesProv}</td>
                      <td className="p-2 text-right text-muted">—</td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
