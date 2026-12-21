"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { mensajeError } from "@/lib/mensaje-error";
import {
  ANOTACION_VACIA,
  estaCompleta,
  faltaOrigen,
  faltaProveedorIngreso,
  filasConResultado,
  normalizarAnotacion,
  numeroStockReal,
  puedeMarcarBorrar,
  relevamientoACSV,
  relevamientoATexto,
  resumenRelevamiento,
  type AnotacionLocal,
  type FilaRelevamiento,
} from "@/lib/relevamiento";

const sb = supabaseBrowser();
const CLAVE_LOCAL = "dtup-relevamiento-v1";
const LIMITE = 60;

type ProductoBase = {
  id_producto: number;
  nombre: string;
  codigo_interno: string | null;
  codigo_ean: string | null;
  stock_actual: number;
  stock_confirmado_at: string | null;
  visible_web: boolean | null;
};

const limpiar = (q: string) => q.replace(/[,()"*%]/g, " ").trim();
const inputCls =
  "w-full rounded-lg border border-line bg-panel px-2.5 py-2 text-sm text-fg placeholder:text-muted focus:border-accent focus:outline-none";
const btnCls =
  "rounded-lg border border-line bg-panel px-3.5 py-2 text-sm font-semibold hover:bg-hover disabled:opacity-40";

function descargar(nombre: string, contenido: string, tipo: string) {
  const url = URL.createObjectURL(new Blob([contenido], { type: tipo }));
  const a = document.createElement("a");
  a.href = url;
  a.download = nombre;
  a.click();
  URL.revokeObjectURL(url);
}

export default function RelevamientoCliente({ nombre }: { nombre: string }) {
  const [q, setQ] = useState("");
  const [items, setItems] = useState<ProductoBase[]>([]);
  const [proveedores, setProveedores] = useState<{ id_proveedor: number; razon_social: string }[]>([]);
  const [provSistema, setProvSistema] = useState<Record<number, string>>({});
  const [anotaciones, setAnotaciones] = useState<Record<number, AnotacionLocal>>({});
  const [msg, setMsg] = useState("");
  const [cargando, setCargando] = useState(true);
  const [copiado, setCopiado] = useState(false);
  const listoRef = useRef(false);

  // Lo anotado se guarda solo en este navegador (nunca en el sistema).
  useEffect(() => {
    try {
      const guardado = localStorage.getItem(CLAVE_LOCAL);
      // Se lee solo en el navegador, después de montar: en el servidor no hay localStorage.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (guardado) setAnotaciones(JSON.parse(guardado) as Record<number, AnotacionLocal>);
    } catch { /* sin almacenamiento local: se sigue en memoria */ }
    listoRef.current = true;
  }, []);
  useEffect(() => {
    if (!listoRef.current) return;
    try { localStorage.setItem(CLAVE_LOCAL, JSON.stringify(anotaciones)); } catch { /* idem */ }
  }, [anotaciones]);

  useEffect(() => {
    sb.from("proveedores").select("id_proveedor,razon_social").order("razon_social").limit(1000).then((r) => {
      if (!r.error) setProveedores((r.data ?? []) as { id_proveedor: number; razon_social: string }[]);
    });
  }, []);

  async function buscar(texto: string) {
    const t = limpiar(texto);
    let sql = sb.from("productos")
      .select("id_producto,nombre,codigo_interno,codigo_ean,stock_actual,stock_confirmado_at,visible_web")
      .eq("estado", "ACTIVO")
      .order("nombre")
      .limit(LIMITE);
    if (t) sql = sql.or(`nombre.ilike.%${t}%,codigo_interno.ilike.%${t}%,codigo_ean.ilike.%${t}%`);
    const r = await sql;
    setCargando(false);
    if (r.error) return setMsg(mensajeError(r.error));
    const datos = (r.data ?? []) as ProductoBase[];
    setItems(datos);
    // Proveedor del sistema: el del primer alias cargado para ese producto.
    if (datos.length) {
      const ids = datos.map((d) => d.id_producto);
      const al = await sb.from("alias_producto_proveedor")
        .select("id_producto,id_proveedor")
        .in("id_producto", ids)
        .order("id_alias")
        .limit(1000);
      if (!al.error) {
        const mapa: Record<number, string> = {};
        const porId = new Map(proveedores.map((p) => [p.id_proveedor, p.razon_social]));
        for (const a of (al.data ?? []) as { id_producto: number; id_proveedor: number }[]) {
          if (!(a.id_producto in mapa)) {
            mapa[a.id_producto] = porId.get(a.id_proveedor) ?? `Proveedor #${a.id_proveedor}`;
          }
        }
        setProvSistema((prev) => ({ ...prev, ...mapa }));
      }
    }
  }

  useEffect(() => {
    const t = setTimeout(() => void buscar(q), 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const filas: FilaRelevamiento[] = useMemo(
    () =>
      items.map((p) => ({
        id_producto: p.id_producto,
        nombre: p.nombre,
        codigo: p.codigo_ean ?? p.codigo_interno ?? "",
        stockSistema: Number(p.stock_actual) || 0,
        stockConfirmadoAt: p.stock_confirmado_at,
        visibleWeb: !!p.visible_web,
        proveedorSistema: provSistema[p.id_producto] ?? "",
        anotacion: anotaciones[p.id_producto] ?? ANOTACION_VACIA,
      })),
    [items, anotaciones, provSistema],
  );

  const resumen = useMemo(() => resumenRelevamiento(filas), [filas]);
  const conResultado = useMemo(() => filasConResultado(filas), [filas]);

  function anotar(id: number, cambios: Partial<AnotacionLocal>) {
    setAnotaciones((prev) => {
      const actual = prev[id] ?? ANOTACION_VACIA;
      return { ...prev, [id]: normalizarAnotacion({ ...actual, ...cambios }) };
    });
  }

  async function copiarResumen() {
    try {
      await navigator.clipboard.writeText(relevamientoATexto(filas));
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
    } catch {
      setMsg("No se pudo copiar solo. Descargá el archivo y mandalo por WhatsApp.");
    }
  }

  function borrarAnotaciones() {
    if (!confirm("¿Borrar todo lo anotado en este navegador? No se tocó nada del sistema; esto solo limpia tus notas locales.")) return;
    setAnotaciones({});
    setMsg("Anotaciones locales borradas.");
  }

  const hoy = new Date().toISOString().slice(0, 10);

  return (
    <main className="mx-auto w-full max-w-6xl space-y-4 p-4 md:p-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Relevamiento local · {nombre}</h1>
          <p className="text-sm text-muted">
            Objetivo mínimo 1: juntar información de <strong>stock real</strong>, <strong>proveedor de ingreso</strong>,{" "}
            <strong>lista o web</strong> (para buscar el costo) y <strong>marcar para borrar</strong>.
          </p>
        </div>
        <form action="/auth/salir" method="post">
          <button type="submit" className={btnCls}>Salir</button>
        </form>
      </header>

      <div role="alert" className="rounded-xl border border-amber-500/60 bg-amber-500/10 p-3.5 text-sm">
        <strong>SOLO RELEVA INFORMACIÓN — no guarda nada en el sistema.</strong>{" "}
        Lo que escribís queda solo en este navegador. Al terminar: <strong>Descargar CSV</strong>, <strong>JSON</strong> o{" "}
        <strong>Copiar resumen</strong> y mandáselo a Ly. Recién después de su confirmación se hace algún cambio real.
      </div>

      <section className="rounded-xl border border-line bg-panel p-3.5 text-sm">
        <h2 className="mb-1 font-semibold">Reglas</h2>
        <ul className="list-disc pl-5">
          <li><strong>Para borrarlo tendría stock real 0</strong> — la casilla BORRARLO solo se puede tildar con 0 contado.</li>
          <li><strong>Stock distinto de 0 tendría un proveedor de ingreso</strong> — anotá de quién ingresó.</li>
          <li><strong>Para buscar costos en lista o web</strong> — elegí dónde se busca el costo de ese producto.</li>
        </ul>
      </section>

      <div className="flex flex-wrap items-center gap-2">
        <input
          className="min-w-56 flex-1 rounded-lg border border-line bg-panel px-3 py-2.5 text-sm"
          placeholder="Buscar producto por nombre, código interno o EAN…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          autoFocus
        />
        <span className="text-sm text-muted">
          Contados: <strong>{resumen.contados}</strong> · A borrar: <strong>{resumen.aBorrar}</strong> · Completos:{" "}
          <strong>{resumen.completos}</strong>
          {resumen.sinProveedor > 0 && <> · <span className="text-red-600">sin proveedor: {resumen.sinProveedor}</span></>}
          {resumen.sinOrigen > 0 && <> · <span className="text-red-600">sin lista/web: {resumen.sinOrigen}</span></>}
        </span>
      </div>

      <div className="flex flex-wrap gap-2">
        <button type="button" className={btnCls} disabled={conResultado.length === 0}
          onClick={() => descargar(`relevamiento-${hoy}.csv`, relevamientoACSV(filas), "text/csv;charset=utf-8")}>
          Descargar CSV ({conResultado.length})
        </button>
        <button type="button" className={btnCls} disabled={conResultado.length === 0}
          onClick={() => descargar(`relevamiento-${hoy}.json`, JSON.stringify(filasConResultado(filas).map((f) => ({
            id_producto: f.id_producto, nombre: f.nombre, codigo: f.codigo,
            stock_sistema: f.stockSistema, visible_web: f.visibleWeb,
            proveedor_sistema: f.proveedorSistema, anotacion: normalizarAnotacion(f.anotacion),
          })), null, 2), "application/json")}>
          Descargar JSON
        </button>
        <button type="button" className={btnCls} disabled={conResultado.length === 0} onClick={copiarResumen}>
          {copiado ? "¡Copiado!" : "Copiar resumen"}
        </button>
        <button type="button" className={btnCls} disabled={conResultado.length === 0} onClick={borrarAnotaciones}>
          Borrar lo anotado (solo este navegador)
        </button>
      </div>

      {msg && <p className="text-sm text-muted" role="status">{msg}</p>}
      {cargando && <p className="text-sm text-muted">Cargando productos…</p>}

      <datalist id="proveedores-lista">
        {proveedores.map((p) => <option key={p.id_proveedor} value={p.razon_social} />)}
      </datalist>

      <div className="space-y-2">
        {filas.map((f) => {
          const a = f.anotacion;
          const n = numeroStockReal(a.stockReal);
          const borrable = puedeMarcarBorrar(a);
          const completa = estaCompleta(f);
          const tocada = a.stockReal.trim() !== "" || a.proveedorIngreso.trim() !== "" || a.origen !== "" || a.borrar || a.nota.trim() !== "";
          return (
            <article key={f.id_producto} className="rounded-xl border border-line bg-panel p-3.5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="font-semibold">
                  {f.nombre}
                  {f.codigo && <span className="ml-2 text-xs font-normal text-muted">cód. {f.codigo}</span>}
                </h3>
                <p className="text-xs text-muted">
                  Sistema: stock {f.stockSistema} {f.stockConfirmadoAt ? "(confirmado)" : "(sin confirmar)"} · web:{" "}
                  {f.visibleWeb ? "Sí" : "No"} · proveedor sistema: {f.proveedorSistema || "—"}
                </p>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2 md:grid-cols-5">
                <label className="block text-xs font-semibold">
                  STOCK REAL contado
                  <input
                    className={inputCls} inputMode="decimal" placeholder={String(f.stockSistema)}
                    value={a.stockReal}
                    onChange={(e) => anotar(f.id_producto, { stockReal: e.target.value })}
                  />
                </label>
                <label className="block text-xs font-semibold">
                  PROVEEDOR de ingreso {n !== null && n > 0 ? "*" : ""}
                  <input
                    className={inputCls} list="proveedores-lista" placeholder="¿De quién ingresó?"
                    value={a.proveedorIngreso}
                    onChange={(e) => anotar(f.id_producto, { proveedorIngreso: e.target.value })}
                  />
                </label>
                <label className="block text-xs font-semibold">
                  Buscar costo en
                  <select
                    className={inputCls} value={a.origen}
                    onChange={(e) => anotar(f.id_producto, { origen: e.target.value as AnotacionLocal["origen"] })}
                  >
                    <option value="">— elegir —</option>
                    <option value="lista">Lista (proveedor)</option>
                    <option value="web">Web</option>
                  </select>
                </label>
                <label className="block text-xs font-semibold md:col-span-2">
                  Nota (opcional)
                  <input
                    className={inputCls} placeholder="Ej.: no se consigue más, viene en el próximo pedido…"
                    value={a.nota}
                    onChange={(e) => anotar(f.id_producto, { nota: e.target.value })}
                  />
                </label>
              </div>

              <div className="mt-2.5 flex flex-wrap items-center gap-3 text-sm">
                <label className={`flex items-center gap-2 font-semibold ${borrable ? "text-red-600" : "text-muted"}`}>
                  <input
                    type="checkbox" className="size-4" checked={a.borrar} disabled={!borrable}
                    onChange={(e) => anotar(f.id_producto, { borrar: e.target.checked })}
                  />
                  BORRARLO (solo con stock real 0)
                </label>
                {tocada && completa && <span className="rounded-full bg-emerald-600/15 px-2.5 py-0.5 text-xs font-bold text-emerald-700 dark:text-emerald-400">Listo</span>}
                {faltaProveedorIngreso(f) && <span className="text-xs font-semibold text-red-600">Falta proveedor de ingreso (stock &gt; 0)</span>}
                {faltaOrigen(f) && <span className="text-xs font-semibold text-red-600">Falta lista/web</span>}
                {a.stockReal.trim() !== "" && n === null && <span className="text-xs font-semibold text-red-600">Stock real inválido</span>}
              </div>
            </article>
          );
        })}
        {!cargando && filas.length === 0 && (
          <p className="rounded-xl border border-line bg-panel p-4 text-sm text-muted">
            Sin resultados para esa búsqueda.
          </p>
        )}
      </div>
    </main>
  );
}
