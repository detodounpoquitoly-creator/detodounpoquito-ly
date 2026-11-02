import Link from "next/link";
import { supabaseServer } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import { TIPOS_COMPROBANTE, labelTipoComprobante } from "@/lib/tipos-comprobante";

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
  proveedores: { razon_social: string } | null;
};

type Mov = {
  id_movimiento_cc: number;
  tipo: string;
  concepto: string | null;
  importe: number | string;
  fecha_operacion: string;
  proveedores: { razon_social: string } | null;
};

type Item = {
  id_item: number;
  descripcion_original: string | null;
  codigo_proveedor: string | null;
  cantidad: number | string;
  precio_unitario: number | string;
  importe_total: number | string;
  estado_coincidencia: string;
  id_producto: number | null;
  comprobantes_compra: {
    numero_comprobante: string;
    fecha_comprobante: string;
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
  estado_final: string | null;
  proveedores: { razon_social: string } | null;
};

const MAPEADOS = ["COINCIDE", "MANUAL"];
const DESCARTADOS = ["DESCARTADO", "IGNORAR"];
const TABS = [
  { id: "comprobantes", label: "Comprobantes" },
  { id: "ingresos", label: "Ingresos" },
  { id: "listas", label: "Listas" },
] as const;

const money = (n: number | string) =>
  Number(n).toLocaleString("es-AR", { style: "currency", currency: "ARS" });
const fecha = (f: string | null) => (f ? new Date(f + "T00:00:00").toLocaleDateString("es-AR") : "—");

const TIPOS_MOV = ["PAGO", "TRANSFERENCIA", "DEBITO", "CREDITO"] as const;

export default async function DrivePage({ searchParams }: { searchParams: Promise<{ tab?: string; tipo?: string }> }) {
  const { tab: tabParam, tipo: tipoParam } = await searchParams;
  const tipo = tipoParam ?? "";
  const tab = (TABS.find((t) => t.id === tabParam)?.id ?? "comprobantes") as (typeof TABS)[number]["id"];

  const sb = await supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) redirect("/login");

  const [compsRes, movsRes, itemsRes, listasRes] = await Promise.all([
    sb.from("comprobantes_compra")
      .select("id_comprobante,tipo_comprobante,numero_comprobante,fecha_comprobante,total_comprobante,estado,proveedores(razon_social)")
      .order("fecha_comprobante", { ascending: false })
      .limit(5000),
    sb.from("movimientos_cuenta_proveedor")
      .select("id_movimiento_cc,tipo,concepto,importe,fecha_operacion,proveedores(razon_social)")
      .order("fecha_operacion", { ascending: false })
      .limit(5000),
    sb.from("items_compra")
      .select("id_item,descripcion_original,codigo_proveedor,cantidad,precio_unitario,importe_total,estado_coincidencia,id_producto,comprobantes_compra!inner(numero_comprobante,fecha_comprobante,proveedores(razon_social))")
      .order("id_item", { ascending: false })
      .limit(5000),
    sb.from("listas_importadas")
      .select("id_lista_importada,id_proveedor,nombre_lista,fecha_lista,fecha_registro,filas_totales,estado_final,proveedores(razon_social)")
      .order("fecha_registro", { ascending: false })
      .limit(500),
  ]);

  const compsAll = (compsRes.data ?? []) as unknown as Comp[];
  const movsAll = (movsRes.data ?? []) as unknown as Mov[];
  const comps = compsAll.filter((c) => !tipo || c.tipo_comprobante === tipo);
  const movs = movsAll.filter((m) => !tipo || m.tipo === tipo);
  // Todos los tipos del catálogo + tipos de movimiento, con conteo (incluye los que tienen cero)
  const conteo = (t: string) => compsAll.filter((c) => c.tipo_comprobante === t).length + movsAll.filter((m) => m.tipo === t).length;
  // Tipos ocultos en esta vista (no se borran de la base): C y M, según pidió Ly
  const TIPOS_OCULTOS = new Set(["FACTURA_C", "FACTURA_M", "NOTA_CREDITO_C", "NOTA_CREDITO_M", "NOTA_DEBITO_C", "NOTA_DEBITO_M", "RECIBO_C"]);
  const todosTipos = [...new Set<string>([...TIPOS_COMPROBANTE, ...TIPOS_MOV])].filter((t) => !TIPOS_OCULTOS.has(t));
  const listas = (listasRes.data ?? []) as unknown as Lista[];
  const items = (itemsRes.data ?? []) as unknown as Item[];

  const pendientes = items.filter((i) => i.estado_coincidencia === "SIN_COINCIDENCIA");
  const mapeados = items.filter((i) => MAPEADOS.includes(i.estado_coincidencia));
  const descartados = items.filter((i) => DESCARTADOS.includes(i.estado_coincidencia));

  // Todos los proveedores activos; para cada uno, su última lista (listas viene ordenada por fecha_registro desc)
  const { data: provsData } = await sb.from("proveedores").select("id_proveedor,razon_social").ilike("estado", "activo").order("razon_social");
  const ultimaPorProv = new Map<number, Lista>();
  for (const l of listas) if (!ultimaPorProv.has(l.id_proveedor)) ultimaPorProv.set(l.id_proveedor, l);
  const filasListas = (provsData ?? []).map((p) => ({ prov: p, ultima: ultimaPorProv.get(p.id_proveedor) ?? null }));

  const idsProd = [...new Set(mapeados.map((i) => i.id_producto).filter((x): x is number => x != null))];
  const { data: prods } = idsProd.length
    ? await sb.from("productos").select("id_producto,nombre").in("id_producto", idsProd)
    : { data: [] as { id_producto: number; nombre: string }[] };
  const nombreProd = new Map((prods ?? []).map((p) => [p.id_producto, p.nombre]));

  const card = "rounded-lg border border-line bg-panel p-4";
  const titulo = "text-sm font-semibold text-muted";
  const th = "p-2 text-left text-xs font-semibold text-muted";
  const td = "p-2 text-sm";
  const tabCls = (activo: boolean) =>
    `rounded-md px-3 py-1.5 text-sm ${activo ? "bg-accent text-white font-semibold" : "border border-line bg-panel hover:bg-hover"}`;

  return (
    <div className="space-y-5 p-4">
      <h1 className="text-2xl font-semibold">Drive</h1>

      <nav className="flex flex-wrap gap-2" aria-label="Secciones de Drive">
        {TABS.map((t) => (
          <Link key={t.id} href={`/panel/drive?tab=${t.id}`} className={tabCls(tab === t.id)}>
            {t.label}
          </Link>
        ))}
      </nav>

      {tab === "comprobantes" && (
        <section className={card}>
          <div className="mb-3 flex flex-wrap gap-1.5">
            <Link href="/panel/drive?tab=comprobantes" className={tabCls(!tipo)}>Todos</Link>
            {todosTipos.map((t) => (
              <Link key={t} href={`/panel/drive?tab=comprobantes&tipo=${t}`} className={tabCls(tipo === t)}>
                {labelTipoComprobante(t)} ({conteo(t)})
              </Link>
            ))}
          </div>
          <p className={titulo}>Comprobantes y movimientos de cuenta ({comps.length + movs.length})</p>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr>
                  <th className={th}>Fecha</th>
                  <th className={th}>Proveedor</th>
                  <th className={th}>Tipo</th>
                  <th className={th}>Número / concepto</th>
                  <th className={th}>Estado</th>
                  <th className={`${th} text-right`}>Importe</th>
                </tr>
              </thead>
              <tbody>
                {comps.map((c) => (
                  <tr key={`c${c.id_comprobante}`} className="border-t border-line">
                    <td className={td}>{fecha(c.fecha_comprobante)}</td>
                    <td className={td}>{c.proveedores?.razon_social ?? "—"}</td>
                    <td className={td}>{labelTipoComprobante(c.tipo_comprobante)}</td>
                    <td className={`${td} font-mono`}>{c.numero_comprobante}</td>
                    <td className={td}>{c.estado}</td>
                    <td className={`${td} text-right font-mono`}>{money(c.total_comprobante)}</td>
                  </tr>
                ))}
                {movs.map((m) => (
                  <tr key={`m${m.id_movimiento_cc}`} className="border-t border-line">
                    <td className={td}>{fecha(m.fecha_operacion)}</td>
                    <td className={td}>{m.proveedores?.razon_social ?? "—"}</td>
                    <td className={td}>{m.tipo}</td>
                    <td className={td}>{m.concepto ?? "—"}</td>
                    <td className={td}>Movimiento</td>
                    <td className={`${td} text-right font-mono`}>{money(m.importe)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {tab === "ingresos" && (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className={card}>
              <p className={titulo}>Ingresos mapeados</p>
              <p className="mt-1 text-2xl font-semibold">{mapeados.length}</p>
            </div>
            <div className={card}>
              <p className={titulo}>Descartados</p>
              <p className="mt-1 text-2xl font-semibold">{descartados.length}</p>
            </div>
            <div className={card}>
              <p className={titulo}>Pendientes de mapear</p>
              <p className={`mt-1 text-2xl font-semibold ${pendientes.length ? "text-accent" : ""}`}>{pendientes.length}</p>
              <Link href="/panel/mapeo" className="text-xs underline">Ir a mapeo</Link>
            </div>
          </div>
          <section className={card}>
            <p className={titulo}>Ingresos mapeados (últimos 200)</p>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr>
                    <th className={th}>Fecha</th>
                    <th className={th}>Proveedor</th>
                    <th className={th}>Descripción</th>
                    <th className={th}>Producto</th>
                    <th className={th}>Estado</th>
                    <th className={`${th} text-right`}>Cantidad</th>
                    <th className={`${th} text-right`}>Precio unitario</th>
                  </tr>
                </thead>
                <tbody>
                  {mapeados.slice(0, 200).map((i) => (
                    <tr key={i.id_item} className="border-t border-line">
                      <td className={td}>{fecha(i.comprobantes_compra?.fecha_comprobante ?? null)}</td>
                      <td className={td}>{i.comprobantes_compra?.proveedores?.razon_social ?? "—"}</td>
                      <td className={td}>{i.descripcion_original ?? i.codigo_proveedor ?? "—"}</td>
                      <td className={td}>{i.id_producto ? (nombreProd.get(i.id_producto) ?? `#${i.id_producto}`) : "—"}</td>
                      <td className={td}>{i.estado_coincidencia === "MANUAL" ? "Vinculado a mano" : "Coincide"}</td>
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
          <p className={titulo}>Proveedores y última lista cargada ({filasListas.length})</p>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr>
                  <th className={th}>Proveedor</th>
                  <th className={th}>Última lista</th>
                  <th className={th}>Cargada el</th>
                  <th className={th}>Filas</th>
                  <th className={th}>Confirmación</th>
                </tr>
              </thead>
              <tbody>
                {filasListas.map(({ prov, ultima }) => (
                  <tr key={prov.id_proveedor} className="border-t border-line">
                    <td className={td}>{prov.razon_social}</td>
                    <td className={td}>{ultima?.nombre_lista ?? "—"}</td>
                    <td className={td}>{ultima ? fecha(ultima.fecha_registro) : "—"}</td>
                    <td className={td}>{ultima?.filas_totales ?? "—"}</td>
                    <td className={td}>{ultima ? `Lista cargada el ${fecha(ultima.fecha_registro)}` : "Sin lista cargada"}</td>
                  </tr>
                ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
