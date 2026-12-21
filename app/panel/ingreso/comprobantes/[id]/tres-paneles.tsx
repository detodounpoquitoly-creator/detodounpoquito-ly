"use client";

// Pantalla del comprobante. Movimientos y Proveedor (con la lista de precios) ya no son columnas fijas:
// son botones arriba que abren un cajón encima de la pantalla. Al cerrarlo se vuelve al mismo lugar,
// sin navegar. Así el comprobante ocupa todo el ancho para documento y renglones.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import ComprobanteUnificado from "@/components/panel/ComprobanteUnificado";
import { btn, etiqueta, inputCls, money } from "@/app/panel/proveedores/ui";
import type { Fila } from "../lista-comprobantes";

type PropsComp = React.ComponentProps<typeof ComprobanteUnificado>;

type ItemLista = {
  id_item_lista: number;
  id_producto: number;
  codigo: string | null;
  descripcion: string;
  kg_u: number | null;
  costo_x: number;
  precio_sugerido: number | null;
  orden: number;
  producto: string | null;
};

type ListaActual = {
  id_lista_importada: number;
  nombre_lista: string;
  marca: string | null;
  costo_tipo: string | null;
  fecha_lista: string;
  archivo_path: string | null;
  id_archivo_drive: string | null;
  items: ItemLista[];
};

type PanelProveedor = {
  id_proveedor: number;
  razon_social: string;
  nombre_corto: string | null;
  cuit: string | null;
  condicion_iva: string | null;
  telefono: string | null;
  celular: string | null;
  contacto: string | null;
  email: string | null;
  web: string | null;
  direccion: string | null;
  nota: string | null;
  estado: string | null;
  fecha_creacion: string | null;
  logo_url: string | null;
  drive_folder_id: string | null;
  saldo: number | null;
  saldo_fecha: string | null;
  lista: ListaActual | null;
};

type Props = PropsComp & {
  filas: Fila[];
  panelProveedor: PanelProveedor;
};

// Blanco, gris y negro. Botones grandes para tocar.
const BOTON_BARRA = "rounded-xl border border-neutral-300 bg-white px-4 py-2.5 text-sm font-semibold text-neutral-900 hover:bg-neutral-100 touch-manipulation dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100 dark:hover:bg-neutral-800";
const BOTON_NEGRO = "rounded-xl bg-neutral-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-neutral-800 disabled:opacity-40 touch-manipulation dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-neutral-200";

const COSTO_TIPO: Record<string, string> = {
  sin_iva_sin_desc: "Sin IVA sin desc.",
  sin_iva_con_desc: "Sin IVA con desc.",
  con_iva_sin_desc: "Con IVA sin desc.",
  con_iva_con_desc: "Con IVA con desc.",
};

// Fecha guardada como date o timestamp sin zona: se muestra el día tal cual, sin pasar por Date.
const fecha = (d: string | null | undefined) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d ?? "");
  return m ? `${Number(m[3])}/${Number(m[2])}/${m[1]}` : "—";
};
const mesAnio = (d: string | null | undefined) => {
  const m = /^(\d{4})-(\d{2})/.exec(d ?? "");
  return m ? `${m[2]}/${m[1]}` : "—";
};
const fechaHora = (d: string | null | undefined) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec(d ?? "");
  return m ? `${Number(m[3])}/${Number(m[2])}/${m[1]} ${m[4]}:${m[5]}` : fecha(d);
};
const num = (n: number | null | undefined) =>
  n == null ? "—" : Number(n).toLocaleString("es-AR", { maximumFractionDigits: 2 });
const iniciales = (s: string) => s.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase() ?? "").join("");

// Cajón que se abre encima de la pantalla. Escape o clic afuera lo cierran; la pantalla no se mueve.
function Cajon({ titulo, lado, onCerrar, children }: {
  titulo: string; lado: "izquierda" | "derecha"; onCerrar: () => void; children: React.ReactNode;
}) {
  useEffect(() => {
    const alTeclear = (e: KeyboardEvent) => { if (e.key === "Escape") onCerrar(); };
    window.addEventListener("keydown", alTeclear);
    return () => window.removeEventListener("keydown", alTeclear);
  }, [onCerrar]);

  return (
    <div className={`fixed inset-0 z-50 flex bg-black/50 ${lado === "derecha" ? "justify-end" : "justify-start"}`} onClick={onCerrar}>
      <div role="dialog" aria-modal="true" aria-label={titulo} onClick={(e) => e.stopPropagation()}
        className={`flex h-full w-full max-w-xl flex-col bg-white text-neutral-900 shadow-xl dark:bg-neutral-950 dark:text-neutral-100 ${lado === "derecha" ? "border-l" : "border-r"} border-neutral-300 dark:border-neutral-700`}>
        <div className="flex items-center justify-between gap-3 border-b border-neutral-300 p-4 dark:border-neutral-700">
          <h2 className="min-w-0 truncate text-base font-bold">{titulo}</h2>
          <button type="button" onClick={onCerrar} className={BOTON_BARRA}>Cerrar</button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-4">{children}</div>
      </div>
    </div>
  );
}

function GrillaMovimientos({ filas, idActual, idProveedorActual, onElegir }: {
  filas: Fila[]; idActual: number; idProveedorActual: number; onElegir: (id: number) => void;
}) {
  const [q, setQ] = useState("");
  const [prov, setProv] = useState(String(idProveedorActual));
  const [estado, setEstado] = useState("");
  const [todos, setTodos] = useState(false);

  const proveedores = useMemo(() => {
    const m = new Map<number, string>();
    for (const f of filas) m.set(f.id_proveedor, f.proveedor);
    return [...m.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [filas]);

  const visibles = filas.filter((x) => {
    if (!todos && prov && x.id_proveedor !== Number(prov)) return false;
    if (estado && x.estado !== estado) return false;
    const t = q.trim().toLowerCase();
    if (!t) return true;
    return x.proveedor.toLowerCase().includes(t) || x.numero_comprobante.toLowerCase().includes(t);
  });

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Movimientos</h3>
        <Link href="/panel/ingreso/comprobantes" className="text-xs underline">Ver todos</Link>
      </div>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar número…" aria-label="Buscar movimiento"
        className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm dark:border-neutral-700 dark:bg-neutral-900" />
      <div className="flex gap-2">
        <select value={todos ? "" : prov} onChange={(e) => { setTodos(!e.target.value); setProv(e.target.value); }} aria-label="Proveedor"
          className="min-w-0 flex-1 rounded-lg border border-neutral-300 bg-white px-2 py-2 text-xs dark:border-neutral-700 dark:bg-neutral-900">
          <option value="">Todos los proveedores</option>
          {proveedores.map(([id, nombre]) => <option key={id} value={id}>{nombre}</option>)}
        </select>
        <select value={estado} onChange={(e) => setEstado(e.target.value)} aria-label="Estado"
          className="rounded-lg border border-neutral-300 bg-white px-2 py-2 text-xs dark:border-neutral-700 dark:bg-neutral-900">
          <option value="">Todos</option>
          {["BORRADOR", "CARGADO", "REVISAR", "APROBADO", "RECHAZADO"].map((e) => <option key={e} value={e}>{e}</option>)}
        </select>
      </div>
      <ul className="space-y-1.5">
        {visibles.map((x) => {
          const actual = x.id_comprobante === idActual;
          return (
            <li key={x.id_comprobante}>
              <button type="button" onClick={() => onElegir(x.id_comprobante)} aria-current={actual ? "page" : undefined}
                className={`w-full rounded-xl border px-3 py-2 text-left text-sm transition-colors touch-manipulation ${actual ? "border-neutral-900 bg-neutral-100 dark:border-neutral-100 dark:bg-neutral-800" : "border-neutral-300 bg-white hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-900 dark:hover:bg-neutral-800"}`}>
                <span className="flex items-baseline justify-between gap-2">
                  <b className="truncate font-semibold">{x.numero_comprobante || `#${x.id_comprobante}`}</b>
                  <span className="shrink-0 tabular-nums">{money(Number(x.total_comprobante) || 0)}</span>
                </span>
                <span className="mt-0.5 flex items-center justify-between gap-2 text-neutral-500">
                  <span className="truncate">{fecha(x.fecha_comprobante)} · {x.proveedor}</span>
                  <span className="shrink-0 rounded px-1 text-xs">{x.estado}</span>
                </span>
              </button>
            </li>
          );
        })}
        {visibles.length === 0 && <li className="px-2 py-4 text-center text-sm text-neutral-500">No hay movimientos con ese filtro.</li>}
      </ul>
      <p className="text-xs text-neutral-500">{visibles.length} de {filas.length}</p>
    </div>
  );
}

function TablaLista({ lista }: { lista: ListaActual }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-neutral-300 dark:border-neutral-700">
      <table className="w-full text-sm">
        <thead className="bg-neutral-100 text-left dark:bg-neutral-800">
          <tr>
            <th className="p-2 text-xs font-semibold text-neutral-500">Código</th>
            <th className="p-2 text-xs font-semibold text-neutral-500">Descripción</th>
            <th className="p-2 text-right text-xs font-semibold text-neutral-500">Kg/U</th>
            <th className="p-2 text-right text-xs font-semibold text-neutral-500">Costo X</th>
            <th className="p-2 text-right text-xs font-semibold text-neutral-500">Precio sugerido</th>
            <th className="p-2 text-xs font-semibold text-neutral-500">Producto vinculado</th>
          </tr>
        </thead>
        <tbody>
          {lista.items.map((i) => (
            <tr key={i.id_item_lista} className="border-t border-neutral-200 dark:border-neutral-800">
              <td className="p-2 font-mono text-xs">{i.codigo ?? "—"}</td>
              <td className="p-2">{i.descripcion}</td>
              <td className="p-2 text-right tabular-nums">{num(i.kg_u)}</td>
              <td className="p-2 text-right font-mono tabular-nums">{money(Number(i.costo_x) || 0)}</td>
              <td className="p-2 text-right font-mono tabular-nums">{i.precio_sugerido == null ? "—" : money(Number(i.precio_sugerido))}</td>
              <td className="p-2">{i.producto ?? `#${i.id_producto}`}</td>
            </tr>
          ))}
          {lista.items.length === 0 && (
            <tr><td colSpan={6} className="p-4 text-center text-sm text-neutral-500">La lista no tiene renglones vinculados.</td></tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

// Drawer con los renglones de la lista vigente.
function DrawerLista({ lista, etiquetaLista, onCerrar }: { lista: ListaActual; etiquetaLista: string; onCerrar: () => void }) {
  return (
    <div className="fixed inset-0 z-[60] flex justify-end bg-black/50" role="dialog" aria-modal="true" aria-label="Lista de precios">
      <div className="flex h-full w-full max-w-4xl flex-col border-l border-neutral-300 bg-white shadow-xl dark:border-neutral-700 dark:bg-neutral-950">
        <div className="flex items-start justify-between gap-3 border-b border-neutral-300 p-4 dark:border-neutral-700">
          <div className="min-w-0">
            <h2 className="truncate text-base font-bold">{etiquetaLista}</h2>
            <p className="text-xs text-neutral-500">
              {lista.nombre_lista} · {lista.items.length} renglón{lista.items.length === 1 ? "" : "es"}
              {lista.costo_tipo ? ` · ${COSTO_TIPO[lista.costo_tipo] ?? lista.costo_tipo}` : ""}
            </p>
          </div>
          <button type="button" onClick={onCerrar} className={BOTON_BARRA + " shrink-0"}>Cerrar</button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-3">
          <TablaLista lista={lista} />
        </div>
      </div>
    </div>
  );
}

function BloqueLista({ lista, nombreProveedor }: { lista: ListaActual | null; nombreProveedor: string }) {
  const [abrir, setAbrir] = useState(false);
  if (!lista) {
    return (
      <section className="space-y-1">
        <p className={etiqueta}>Lista actual</p>
        <p className="text-sm text-neutral-500">Sin lista de precios cargada.</p>
      </section>
    );
  }
  // Etiqueta pedida por Ly: Raymundo · Eukanuba · 11/2026 (proveedor · marca · mes/año).
  const etiquetaLista = [nombreProveedor, lista.marca || lista.nombre_lista, mesAnio(lista.fecha_lista)].filter(Boolean).join(" · ");
  return (
    <section className="space-y-2">
      <p className={etiqueta}>Lista actual</p>
      <button type="button" onClick={() => setAbrir(true)} className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2.5 text-left text-sm hover:bg-neutral-100 touch-manipulation dark:border-neutral-700 dark:bg-neutral-900 dark:hover:bg-neutral-800">
        <span className="block font-semibold">{etiquetaLista}</span>
        <span className="block text-xs text-neutral-500">
          {lista.nombre_lista} · {lista.items.length} renglón{lista.items.length === 1 ? "" : "es"}
          {lista.costo_tipo ? ` · ${COSTO_TIPO[lista.costo_tipo] ?? lista.costo_tipo}` : ""}
        </span>
      </button>
      {abrir && <DrawerLista lista={lista} etiquetaLista={etiquetaLista} onCerrar={() => setAbrir(false)} />}
    </section>
  );
}

type BorradorProv = {
  nombre_corto: string; web: string; email: string; telefono: string; celular: string;
  contacto: string; direccion: string; nota: string; drive_folder_id: string;
};

function FichaProveedor({ p }: { p: PanelProveedor }) {
  const router = useRouter();
  const [editando, setEditando] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [logoSubiendo, setLogoSubiendo] = useState(false);
  const archivoLogo = useRef<HTMLInputElement>(null);
  const [b, setB] = useState<BorradorProv>({
    nombre_corto: p.nombre_corto ?? "", web: p.web ?? "", email: p.email ?? "", telefono: p.telefono ?? "",
    celular: p.celular ?? "", contacto: p.contacto ?? "", direccion: p.direccion ?? "", nota: p.nota ?? "",
    drive_folder_id: p.drive_folder_id ?? "",
  });
  const campo = (k: keyof BorradorProv) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setB((x) => ({ ...x, [k]: e.target.value }));

  const nombre = p.nombre_corto || p.razon_social;
  const drive = p.drive_folder_id ? `https://drive.google.com/drive/folders/${p.drive_folder_id}` : null;

  async function guardar() {
    setGuardando(true); setError(null);
    const r = await fetch(`/api/admin/proveedores/${p.id_proveedor}`, {
      method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b),
    });
    const j = await r.json().catch(() => ({}));
    setGuardando(false);
    if (!r.ok) return setError(j.error ?? "No se pudo guardar");
    setEditando(false);
    router.refresh();
  }

  async function subirLogo(f: File | undefined) {
    if (!f) return;
    setLogoSubiendo(true); setError(null);
    const fd = new FormData();
    fd.append("archivo", f);
    const r = await fetch(`/api/admin/proveedores/${p.id_proveedor}/logo`, { method: "POST", body: fd });
    const j = await r.json().catch(() => ({}));
    setLogoSubiendo(false);
    if (!r.ok) return setError(j.error ?? "No se pudo subir el logo");
    if (archivoLogo.current) archivoLogo.current.value = "";
    router.refresh();
  }

  const campoTexto = (k: keyof BorradorProv, label: string, placeholder?: string) => (
    <label className="block">
      <span className="text-xs text-neutral-500">{label}</span>
      <input value={b[k]} onChange={campo(k)} placeholder={placeholder} className={inputCls} />
    </label>
  );

  return (
    <div className="space-y-5">
      <section className="flex items-start gap-3">
        <div className="relative shrink-0">
          {(() => {
            const logo = p.logo_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={p.logo_url} alt={`Logo de ${p.razon_social}`} className="h-12 w-12 rounded-lg border border-neutral-300 bg-white object-contain" />
            ) : (
              <span className="flex h-12 w-12 items-center justify-center rounded-lg border border-neutral-300 bg-neutral-100 text-sm font-bold text-neutral-500 dark:border-neutral-700 dark:bg-neutral-800">
                {iniciales(p.razon_social)}
              </span>
            );
            // Clic en el logo → carpeta de Drive del proveedor.
            return drive ? (
              <a href={drive} target="_blank" rel="noopener noreferrer" title="Abrir carpeta de Drive" className="block">
                {logo}
              </a>
            ) : logo;
          })()}
          {editando && (
            <button type="button" onClick={() => archivoLogo.current?.click()} disabled={logoSubiendo}
              className="mt-1 w-12 text-[10px] underline text-neutral-500 disabled:opacity-50">
              {logoSubiendo ? "…" : "Logo"}
            </button>
          )}
          <input ref={archivoLogo} type="file" accept="image/*" className="hidden" onChange={(e) => subirLogo(e.target.files?.[0])} />
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-base font-bold" title={p.razon_social}>{nombre}</h3>
          {p.nombre_corto && <p className="truncate text-xs text-neutral-500">{p.razon_social}</p>}
          <p className="mt-0.5 text-xs text-neutral-500">{p.estado ?? "—"}</p>
        </div>
        <button type="button" onClick={() => { setEditando((v) => !v); setError(null); }} className={btn + " shrink-0"}>
          {editando ? "Cancelar" : "Editar"}
        </button>
      </section>

      {error && <p className="rounded-md border border-neutral-400 bg-neutral-100 p-2 text-xs text-neutral-800 dark:bg-neutral-800 dark:text-neutral-200">{error}</p>}

      {editando ? (
        <section className="space-y-2">
          <p className={etiqueta}>Editar proveedor</p>
          <div className="grid grid-cols-2 gap-2">
            {campoTexto("nombre_corto", "Nombre corto", "Raymundo")}
            {campoTexto("web", "Web", "https://…")}
          </div>
          {campoTexto("email", "Email")}
          <div className="grid grid-cols-2 gap-2">
            {campoTexto("telefono", "Teléfono")}
            {campoTexto("celular", "Celular")}
          </div>
          {campoTexto("contacto", "Contacto")}
          {campoTexto("direccion", "Dirección")}
          {campoTexto("drive_folder_id", "Carpeta de Drive", "ID o link de la carpeta")}
          <label className="block">
            <span className="text-xs text-neutral-500">Nota</span>
            <textarea value={b.nota} onChange={campo("nota")} rows={2} className={inputCls} />
          </label>
          <button type="button" onClick={guardar} disabled={guardando} className={BOTON_NEGRO + " w-full"}>
            {guardando ? "Guardando…" : "Guardar cambios"}
          </button>
        </section>
      ) : (
        <section className="space-y-1 text-sm">
          <p className={etiqueta}>Datos</p>
          <dl className="space-y-1">
            <div className="flex justify-between gap-2"><dt className="text-neutral-500">CUIT</dt><dd className="font-mono">{p.cuit ?? "—"}</dd></div>
            <div className="flex justify-between gap-2"><dt className="text-neutral-500">Condición IVA</dt><dd>{p.condicion_iva ?? "—"}</dd></div>
            <div className="flex justify-between gap-2"><dt className="text-neutral-500">Teléfono</dt><dd>{p.telefono ?? p.celular ?? "—"}</dd></div>
            <div className="flex justify-between gap-2"><dt className="text-neutral-500">Contacto</dt><dd>{p.contacto ?? "—"}</dd></div>
            <div className="flex justify-between gap-2"><dt className="text-neutral-500">Email</dt><dd className="truncate">{p.email ? <a className="underline" href={`mailto:${p.email}`}>{p.email}</a> : "—"}</dd></div>
            <div className="flex justify-between gap-2"><dt className="text-neutral-500">Web</dt><dd className="truncate">{p.web ? <a className="underline" href={p.web.startsWith("http") ? p.web : `https://${p.web}`} target="_blank" rel="noopener noreferrer">{p.web}</a> : "—"}</dd></div>
            <div className="flex justify-between gap-2"><dt className="text-neutral-500">Dirección</dt><dd className="text-right">{p.direccion ?? "—"}</dd></div>
            <div className="flex justify-between gap-2"><dt className="text-neutral-500">Alta</dt><dd>{fechaHora(p.fecha_creacion)}</dd></div>
          </dl>
          {p.nota && <p className="rounded-md bg-neutral-100 p-2 text-xs text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300">{p.nota}</p>}
        </section>
      )}

      <section className="space-y-1">
        <p className={etiqueta}>Cuenta corriente</p>
        <p className="text-sm">
          Saldo: <b className="tabular-nums">{p.saldo == null ? "—" : money(p.saldo)}</b>
        </p>
        <p className="text-xs text-neutral-500">Fecha del saldo: {fechaHora(p.saldo_fecha)}</p>
      </section>

      <section className="space-y-1">
        <p className={etiqueta}>Carpeta</p>
        {drive ? (
          <a href={drive} target="_blank" rel="noopener noreferrer" className={btn + " inline-flex w-full items-center justify-center gap-2"}>
            📁 Abrir carpeta de Drive
          </a>
        ) : (
          <p className="text-sm text-neutral-500">Sin carpeta de Drive configurada.</p>
        )}
      </section>
    </div>
  );
}

export default function ComprobantesTresPaneles(props: Props) {
  const { filas, panelProveedor, ...compProps } = props;
  const router = useRouter();
  // Qué cajón está abierto: null = ninguno (la pantalla queda como está).
  const [panel, setPanel] = useState<"movimientos" | "proveedor" | null>(null);
  const cerrar = useCallback(() => setPanel(null), []);
  const irA = (id: number) => { setPanel(null); router.push(`/panel/ingreso/comprobantes/${id}`); };

  const p = panelProveedor;
  const nombreProveedor = p.nombre_corto || p.razon_social;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => setPanel("movimientos")} aria-expanded={panel === "movimientos"} className={BOTON_BARRA}>
          ☰ Movimientos
        </button>
        <button type="button" onClick={() => setPanel("proveedor")} aria-expanded={panel === "proveedor"} className={BOTON_BARRA}>
          Proveedor y lista
        </button>
      </div>

      <ComprobanteUnificado {...compProps} saldoProveedor={p.saldo} volverHref="/panel/ingreso/comprobantes" />

      {panel === "movimientos" && (
        <Cajon titulo="Movimientos" lado="izquierda" onCerrar={cerrar}>
          <GrillaMovimientos filas={filas} idActual={compProps.comp.id_comprobante} idProveedorActual={p.id_proveedor} onElegir={irA} />
        </Cajon>
      )}

      {panel === "proveedor" && (
        <Cajon titulo={`Proveedor · ${nombreProveedor}`} lado="derecha" onCerrar={cerrar}>
          <BloqueLista lista={p.lista} nombreProveedor={nombreProveedor} />
          <div className="mt-6 border-t border-neutral-300 pt-6 dark:border-neutral-700">
            <FichaProveedor p={p} />
          </div>
        </Cajon>
      )}
    </div>
  );
}
