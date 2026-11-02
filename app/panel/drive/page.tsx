import Link from "next/link";
import { supabaseServer, usuarioActual } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import { TIPOS_COMPROBANTE, labelTipoComprobante } from "@/lib/tipos-comprobante";
import { puede } from "@/lib/permisos";
import ActualizarDrive from "./actualizar-drive";

export const metadata = {
  title: "Drive",
  description: "Comprobantes, ingresos y listas importadas, con pendientes de mapeo",
};

type Comp = {
  id_comprobante: number;
  tipo_comprobante: string;
  numero_comprobante: string;
  fecha_comprobante: string;
  total_comprobante: number | string;
  estado: string;
  id_proveedor: number;
  proveedores: { razon_social: string } | null;
};

type Mov = {
  id_movimiento_cc: number;
  tipo: string;
  concepto: string | null;
  importe: number | string;
  fecha_operacion: string;
  id_proveedor: number;
  proveedores: { razon_social: string } | null;
};

type Item = {
  id_item: number;
  cantidad: number | string;
  precio_unitario: number | string;
  estado_coincidencia: string;
  id_producto: number | null;
  comprobantes_compra: {
    fecha_comprobante: string;
    id_proveedor: number;
    proveedores: { razon_social: string } | null;
  } | null;
};

type Lista = {
  id_lista_importada: number;
  id_proveedor: number;
  nombre_lista: string;
  fecha_lista: string | null;
  fecha_registro: string;
  filas_totales: number | null;
  proveedores: { razon_social: string } | null;
};

const MAPEADOS = ["COINCIDE", "MANUAL"];
const DESCARTADOS = ["DESCARTADO", "IGNORAR"];
const TIPOS_MOV = ["PAGO", "TRANSFERENCIA", "DEBITO", "CREDITO"] as const;
// Tipos ocultos en esta vista (no se borran de la base)
const TIPOS_OCULTOS = new Set(["FACTURA_C", "FACTURA_M", "NOTA_CREDITO_C", "NOTA_CREDITO_M", "NOTA_DEBITO_C", "NOTA_DEBITO_M", "RECIBO_C"]);
const TABS = [
  { id: "comprobantes", label: "Comprobantes" },
  { id: "ingresos", label: "Ingresos" },
  { id: "listas", label: "Listas" },
  { id: "proveedores", label: "Proveedores" },
] as const;
const btnCls = "rounded-md border border-line bg-panel px-3 py-1.5 text-sm hover:bg-hover";
const ESTADOS_INGRESO = [
  { id: "mapeado", label: "Mapeado (coincide)" },
  { id: "manual", label: "Vinculado a mano" },
  { id: "pendiente", label: "Pendiente de mapear" },
  { id: "descartado", label: "Descartado / ignorado" },
] as const;

const money = (n: number | string) => Number(n).toLocaleString("es-AR", { style: "currency", currency: "ARS" });
const fecha = (f: string | null) => (f ? new Date(f + "T00:00:00").toLocaleDateString("es-AR") : "—");
const mes = (f: string | null) => (f ? f.slice(0, 7) : "");

const selectCls = "rounded border border-line bg-panel px-2 py-1 text-sm";
const card = "rounded-lg border border-line bg-panel p-4";
const titulo = "text-sm font-semibold text-muted";
const th = "p-2 text-left text-xs font-semibold text-muted";
const td = "p-2 text-sm";

export default async function DrivePage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; tipo?: string; prov?: string; mes?: string; producto?: string; estado?: string }>;
}) {
  const sp = await searchParams;
  const tab = (TABS.find((t) => t.id === sp.tab)?.id ?? "comprobantes") as (typeof TABS)[number]["id"];

  const sb = await supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) redirect("/login");
  const { rol, permisos } = await usuarioActual();
  const puedeIngreso = puede(rol, permisos, "ingreso");
  const puedeCompras = puede(rol, permisos, "compras");
  const puedeProveedores = puede(rol, permisos, "proveedores");

  const [compsRes, movsRes, itemsRes, provsRes] = await Promise.all([
    sb.from("comprobantes_compra")
      .select("id_comprobante,tipo_comprobante,numero_comprobante,fecha_comprobante,total_comprobante,estado,id_proveedor,proveedores(razon_social)")
      .order("fecha_comprobante", { ascending: false }).limit(5000),
    sb.from("movimientos_cuenta_proveedor")
      .select("id_movimiento_cc,tipo,concepto,importe,fecha_operacion,id_proveedor,proveedores(razon_social)")
      .order("fecha_operacion", { ascending: false }).limit(5000),
    sb.from("items_compra")
      .select("id_item,cantidad,precio_unitario,estado_coincidencia,id_producto,comprobantes_compra!inner(fecha_comprobante,id_proveedor,proveedores(razon_social))")
      .order("id_item", { ascending: false }).limit(5000),
    sb.from("proveedores").select("id_proveedor,razon_social").ilike("estado", "activo").order("razon_social"),
  ]);

  const compsAll = (compsRes.data ?? []) as unknown as Comp[];
  const movsAll = (movsRes.data ?? []) as unknown as Mov[];
  const items = (itemsRes.data ?? []) as unknown as Item[];
  const provs = provsRes.data ?? [];
  // Pestaña Proveedores: todos (activos e inactivos), con su estado
  const { data: provsTodosData } = await sb.from("proveedores").select("id_proveedor,razon_social,cuit,estado").order("razon_social");
  const provsTodos = provsTodosData ?? [];
  const provNombre = new Map(provs.map((p) => [p.id_proveedor, p.razon_social]));

  // ── Comprobantes ──
  const todosTipos = [...new Set<string>([...TIPOS_COMPROBANTE, ...TIPOS_MOV])].filter((t) => !TIPOS_OCULTOS.has(t));
  const conteo = (t: string) => compsAll.filter((c) => c.tipo_comprobante === t).length + movsAll.filter((m) => m.tipo === t).length;
  const provFiltro = sp.prov ?? "";
  const comps = compsAll.filter((c) => (!sp.tipo || c.tipo_comprobante === sp.tipo) && (!provFiltro || String(c.id_proveedor) === provFiltro));
  const movs = movsAll.filter((m) => (!sp.tipo || m.tipo === sp.tipo) && (!provFiltro || String(m.id_proveedor) === provFiltro));

  // ── Ingresos (ítems) ──
  const ingresoEstado = (i: Item) =>
    i.estado_coincidencia === "COINCIDE" ? "mapeado"
      : i.estado_coincidencia === "MANUAL" ? "manual"
      : i.estado_coincidencia === "SIN_COINCIDENCIA" ? "pendiente"
      : DESCARTADOS.includes(i.estado_coincidencia) ? "descartado" : "otro";
  const idsProd = [...new Set(items.map((i) => i.id_producto).filter((x): x is number => x != null))];
  const { data: prods } = idsProd.length
    ? await sb.from("productos").select("id_producto,nombre").in("id_producto", idsProd)
    : { data: [] as { id_producto: number; nombre: string }[] };
  const nombreProd = new Map((prods ?? []).map((p) => [p.id_producto, p.nombre]));
  const ingresosFiltrados = items.filter((i) =>
    (!sp.estado || ingresoEstado(i) === sp.estado) &&
    (!provFiltro || String(i.comprobantes_compra?.id_proveedor) === provFiltro) &&
    (!sp.mes || mes(i.comprobantes_compra?.fecha_comprobante ?? null) === sp.mes) &&
    (!sp.producto || String(i.id_producto) === sp.producto)
  );
  const meses = [...new Set(items.map((i) => mes(i.comprobantes_compra?.fecha_comprobante ?? null)).filter(Boolean))].sort().reverse();
  const productosFiltro = [...new Set(items.map((i) => i.id_producto).filter((x): x is number => x != null))];
  const pendientes = items.filter((i) => ingresoEstado(i) === "pendiente").length;
  const mapeados = items.filter((i) => ingresoEstado(i) === "mapeado" || ingresoEstado(i) === "manual").length;
  const descartados = items.filter((i) => ingresoEstado(i) === "descartado").length;

  // ── Listas: misma fuente que la vista de proveedores (historial_costos_producto, tipo_fuente 'lista') ──
  const docsLista: { id_proveedor: number; numero_documento: string | null; fecha_documento: string | null }[] = [];
  for (let a = 0; a < 50000; a += 1000) {
    const { data } = await sb.from("historial_costos_producto")
      .select("id_proveedor,numero_documento,fecha_documento").eq("tipo_fuente", "lista")
      .order("id_historial").range(a, a + 999);
    if (!data || data.length === 0) break;
    docsLista.push(...(data as typeof docsLista));
    if (data.length < 1000) break;
  }
  const listaResumen = new Map<number, { docs: Set<string>; ultima: string | null; ultimoDoc: string | null }>();
  for (const d of docsLista) {
    const r = listaResumen.get(d.id_proveedor) ?? { docs: new Set<string>(), ultima: null, ultimoDoc: null };
    const doc = d.numero_documento ?? "";
    r.docs.add(doc);
    if (d.fecha_documento && (!r.ultima || d.fecha_documento > r.ultima)) { r.ultima = d.fecha_documento; r.ultimoDoc = doc; }
    listaResumen.set(d.id_proveedor, r);
  }

  const tabHref = (t: string, extra = "") => `/panel/drive?tab=${t}${extra}`;

  // Comprobantes y movimientos en una sola lista, ordenada por fecha (más reciente primero)
  const filasComp = [
    ...comps.map((c) => ({ k: `c${c.id_comprobante}`, f: c.fecha_comprobante, prov: c.proveedores?.razon_social ?? "—", tipo: labelTipoComprobante(c.tipo_comprobante), num: c.numero_comprobante, est: c.estado, imp: c.total_comprobante })),
    ...movs.map((m) => ({ k: `m${m.id_movimiento_cc}`, f: m.fecha_operacion, prov: m.proveedores?.razon_social ?? "—", tipo: m.tipo, num: m.concepto ?? "—", est: "Movimiento", imp: m.importe })),
  ].sort((a, b) => b.f.localeCompare(a.f));

  // Ingresos ordenados por fecha de comprobante (más reciente primero)
  const ingresosOrdenados = [...ingresosFiltrados].sort((a, b) =>
    (b.comprobantes_compra?.fecha_comprobante ?? "").localeCompare(a.comprobantes_compra?.fecha_comprobante ?? ""));

  // Filas alternadas para leer mejor
  const zebra = (idx: number) => (idx % 2 === 1 ? "bg-hover/40" : "");

  const resumen = [
    { label: "Ingreso mapeado", n: mapeados, href: tabHref("ingresos", "&estado=mapeado"), alerta: false },
    { label: "Descartado", n: descartados, href: tabHref("ingresos", "&estado=descartado"), alerta: false },
    { label: "Pendiente de mapear", n: pendientes, href: tabHref("ingresos", "&estado=pendiente"), alerta: pendientes > 0 },
  ];

  return (
    <div className="space-y-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">Drive</h1>
        <div className="flex flex-wrap items-center gap-2">
          {rol === "administrador" && <Link href="/panel/mapeo" className={btnCls}>Mapeo de ítems</Link>}
          {rol === "administrador" && <Link href="/panel/revision" className={btnCls}>Revisión de comprobantes</Link>}
          <ActualizarDrive />
        </div>
      </div>

      <nav className="flex flex-wrap gap-2" aria-label="Secciones de Drive">
        {TABS.map((t) => (
          <Link key={t.id} href={tabHref(t.id)}
            className={`rounded-md px-3 py-1.5 text-sm ${tab === t.id ? "bg-accent font-semibold text-white" : "border border-line bg-panel hover:bg-hover"}`}>
            {t.label}
          </Link>
        ))}
      </nav>

      {tab === "comprobantes" && (
        <section className={card}>
          <div className="mb-3 flex justify-end">
            {puedeCompras && <Link href="/panel/compras" className={btnCls}>Ir a Comprobantes (carga y edición)</Link>}
          </div>
          <form method="get" className="mb-3 flex flex-wrap items-end gap-2">
            <input type="hidden" name="tab" value="comprobantes" />
            <label className="text-xs text-muted">Tipo
              <select name="tipo" defaultValue={sp.tipo ?? ""} className={`${selectCls} ml-1`}>
                <option value="">Todos los tipos</option>
                {todosTipos.map((t) => <option key={t} value={t}>{labelTipoComprobante(t)} ({conteo(t)})</option>)}
              </select>
            </label>
            <label className="text-xs text-muted">Proveedor
              <select name="prov" defaultValue={provFiltro} className={`${selectCls} ml-1`}>
                <option value="">Todos los proveedores</option>
                {provs.map((p) => <option key={p.id_proveedor} value={p.id_proveedor}>{p.razon_social}</option>)}
              </select>
            </label>
            <button type="submit" className="rounded border border-line px-3 py-1 text-sm hover:bg-hover">Filtrar</button>
            <Link href={tabHref("comprobantes")} className="text-sm underline">Limpiar</Link>
          </form>
          <p className={titulo}>Comprobantes y movimientos de cuenta ({comps.length + movs.length})</p>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr>
                  <th className={th}>Fecha</th><th className={th}>Proveedor</th><th className={th}>Tipo</th>
                  <th className={th}>Número / concepto</th><th className={th}>Estado</th><th className={`${th} text-right`}>Importe</th>
                </tr>
              </thead>
              <tbody>
                {filasComp.map((r, idx) => (
                  <tr key={r.k} className={`border-t border-line ${zebra(idx)}`}>
                    <td className={td}>{fecha(r.f)}</td>
                    <td className={td}>{r.prov}</td>
                    <td className={td}>{r.tipo}</td>
                    <td className={`${td} font-mono`}>{r.num}</td>
                    <td className={td}>{r.est}</td>
                    <td className={`${td} text-right font-mono`}>{money(r.imp)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {tab === "ingresos" && (
        <>
          <div className="flex justify-end">
            {puedeIngreso && <Link href="/panel/ingreso" className={btnCls}>Ir a Ingreso de mercadería</Link>}
          </div>
          <div className="grid gap-2 sm:grid-cols-3">
            {resumen.map((r) => (
              <Link key={r.label} href={r.href}
                className={`rounded-md border-2 p-2 hover:bg-hover ${r.alerta ? "border-accent" : "border-line"}`}>
                <p className="text-xs text-muted">{r.label}</p>
                <p className={`text-lg font-semibold ${r.alerta ? "text-accent" : ""}`}>{r.n}</p>
              </Link>
            ))}
          </div>
          <section className={card}>
            <form method="get" className="mb-3 flex flex-wrap items-end gap-2">
              <input type="hidden" name="tab" value="ingresos" />
              <label className="text-xs text-muted">Fecha (mes)
                <select name="mes" defaultValue={sp.mes ?? ""} className={`${selectCls} ml-1`}>
                  <option value="">Todas</option>
                  {meses.map((m) => <option key={m} value={m}>{m}</option>)}
                </select>
              </label>
              <label className="text-xs text-muted">Proveedor
                <select name="prov" defaultValue={provFiltro} className={`${selectCls} ml-1`}>
                  <option value="">Todos</option>
                  {provs.map((p) => <option key={p.id_proveedor} value={p.id_proveedor}>{p.razon_social}</option>)}
                </select>
              </label>
              <label className="text-xs text-muted">Producto
                <select name="producto" defaultValue={sp.producto ?? ""} className={`${selectCls} ml-1`}>
                  <option value="">Todos</option>
                  {productosFiltro.map((id) => <option key={id} value={id}>{nombreProd.get(id) ?? `#${id}`}</option>)}
                </select>
              </label>
              <label className="text-xs text-muted">Estado
                <select name="estado" defaultValue={sp.estado ?? ""} className={`${selectCls} ml-1`}>
                  <option value="">Todos</option>
                  {ESTADOS_INGRESO.map((e) => <option key={e.id} value={e.id}>{e.label}</option>)}
                </select>
              </label>
              <button type="submit" className="rounded border border-line px-3 py-1 text-sm hover:bg-hover">Filtrar</button>
              <Link href={tabHref("ingresos")} className="text-sm underline">Limpiar</Link>
            </form>
            <p className={titulo}>Ingresos ({ingresosFiltrados.length})</p>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr>
                    <th className={th}>Fecha</th><th className={th}>Proveedor</th><th className={th}>Producto</th>
                    <th className={th}>Estado</th><th className={`${th} text-right`}>Cantidad</th><th className={`${th} text-right`}>Precio unitario</th>
                  </tr>
                </thead>
                <tbody>
                  {ingresosOrdenados.slice(0, 300).map((i, idx) => (
                    <tr key={i.id_item} className={`border-t border-line ${zebra(idx)}`}>
                      <td className={td}>{fecha(i.comprobantes_compra?.fecha_comprobante ?? null)}</td>
                      <td className={td}>{i.comprobantes_compra?.proveedores?.razon_social ?? "—"}</td>
                      <td className={td}>{i.id_producto ? (nombreProd.get(i.id_producto) ?? `#${i.id_producto}`) : "—"}</td>
                      <td className={td}>{ESTADOS_INGRESO.find((e) => e.id === ingresoEstado(i))?.label ?? i.estado_coincidencia}</td>
                      <td className={`${td} text-right font-mono`}>{Number(i.cantidad).toLocaleString("es-AR")}</td>
                      <td className={`${td} text-right font-mono`}>{money(i.precio_unitario)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      {tab === "listas" && (
        <section className={card}>
          <p className={titulo}>Proveedores y última lista cargada ({provs.length})</p>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr>
                  <th className={th}>Proveedor</th><th className={th}>Listas cargadas</th><th className={th}>Última lista (documento)</th>
                  <th className={th}>Fecha de la última lista</th>
                </tr>
              </thead>
              <tbody>
                {provs.map((p, idx) => {
                  const r = listaResumen.get(p.id_proveedor);
                  return (
                    <tr key={p.id_proveedor} className={`border-t border-line ${zebra(idx)}`}>
                      <td className={td}>{p.razon_social}</td>
                      <td className={td}>{r ? r.docs.size : 0}</td>
                      <td className={td}>{r?.ultimoDoc || "—"}</td>
                      <td className={td}>{r?.ultima ? fecha(r.ultima) : "Sin lista cargada"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {tab === "proveedores" && (
        <section className={card}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className={titulo}>Proveedores ({provsTodos.length})</p>
            {puedeProveedores && <Link href="/panel/proveedores" className={btnCls}>Abrir Proveedores (cuenta corriente y carga)</Link>}
          </div>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr>
                  <th className={th}>Proveedor</th><th className={th}>CUIT</th><th className={th}>Estado</th>
                </tr>
              </thead>
              <tbody>
                {provsTodos.map((p, idx) => (
                  <tr key={p.id_proveedor} className={`border-t border-line ${zebra(idx)}`}>
                    <td className={td}>{p.razon_social}</td>
                    <td className={`${td} font-mono`}>{p.cuit || "—"}</td>
                    <td className={td}>{String(p.estado).toLowerCase() === "activo" ? "Activo" : "Inactivo"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
