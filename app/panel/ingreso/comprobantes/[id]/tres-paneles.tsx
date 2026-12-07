"use client";

// Pantalla de tres paneles del comprobante: movimientos, comprobante y proveedor.
// En escritorio se ven los tres a la vez; en celular se elige con pestañas Comprobante / Lista / Proveedor.
import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import ComprobanteUnificado from "@/components/panel/ComprobanteUnificado";
import { btn, btnPrimary, etiqueta, inputCls, money } from "@/app/panel/proveedores/ui";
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
    <div className="flex h-full min-h-0 flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-muted">Movimientos</h2>
        <Link href="/panel/ingreso/comprobantes" className="text-xs underline">Ver todos</Link>
      </div>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar número…" aria-label="Buscar movimiento"
        className="w-full rounded-md border border-line bg-panel px-2 py-1.5 text-sm" />
      <div className="flex gap-1">
        <select value={todos ? "" : prov} onChange={(e) => { setTodos(!e.target.value); setProv(e.target.value); }} aria-label="Proveedor"
          className="min-w-0 flex-1 rounded-md border border-line bg-panel px-2 py-1.5 text-xs">
          <option value="">Todos los proveedores</option>
          {proveedores.map(([id, nombre]) => <option key={id} value={id}>{nombre}</option>)}
        </select>
        <select value={estado} onChange={(e) => setEstado(e.target.value)} aria-label="Estado"
          className="rounded-md border border-line bg-panel px-2 py-1.5 text-xs">
          <option value="">Todos</option>
          {["BORRADOR", "CARGADO", "REVISAR", "APROBADO", "RECHAZADO"].map((e) => <option key={e} value={e}>{e}</option>)}
        </select>
      </div>
      <ul className="-mx-1 min-h-0 flex-1 space-y-1 overflow-y-auto px-1">
        {visibles.map((x) => {
          const actual = x.id_comprobante === idActual;
          return (
            <li key={x.id_comprobante}>
              <button type="button" onClick={() => onElegir(x.id_comprobante)} aria-current={actual ? "page" : undefined}
                className={`w-full rounded-lg border px-2 py-1.5 text-left text-xs transition-colors ${actual ? "border-accent bg-hover" : "border-line bg-panel hover:bg-hover"}`}>
                <span className="flex items-baseline justify-between gap-2">
                  <b className="truncate font-semibold">{x.numero_comprobante || `#${x.id_comprobante}`}</b>
                  <span className="shrink-0 tabular-nums">{money(Number(x.total_comprobante) || 0)}</span>
                </span>
                <span className="mt-0.5 flex items-center justify-between gap-2 text-muted">
                  <span className="truncate">{fecha(x.fecha_comprobante)} · {x.proveedor}</span>
                  <span className={`shrink-0 rounded px-1 ${x.estado === "APROBADO" ? "text-neutral-600" : ""}`}>{x.estado}</span>
                </span>
              </button>
            </li>
          );
        })}
        {visibles.length === 0 && <li className="px-2 py-4 text-center text-xs text-muted">No hay movimientos con ese filtro.</li>}
      </ul>
      <p className="text-[11px] text-muted">{visibles.length} de {filas.length}</p>
    </div>
  );
}

function TablaLista({ lista }: { lista: ListaActual }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-line">
      <table className="w-full text-sm">
        <thead className="bg-hover text-left">
          <tr>
            <th className="p-2 text-xs font-semibold text-muted">Código</th>
            <th className="p-2 text-xs font-semibold text-muted">Descripción</th>
            <th className="p-2 text-right text-xs font-semibold text-muted">Kg/U</th>
            <th className="p-2 text-right text-xs font-semibold text-muted">Costo X</th>
            <th className="p-2 text-right text-xs font-semibold text-muted">Precio sugerido</th>
            <th className="p-2 text-xs font-semibold text-muted">Producto vinculado</th>
          </tr>
        </thead>
        <tbody>
          {lista.items.map((i) => (
            <tr key={i.id_item_lista} className="border-t border-line">
              <td className="p-2 font-mono text-xs">{i.codigo ?? "—"}</td>
              <td className="p-2">{i.descripcion}</td>
              <td className="p-2 text-right tabular-nums">{num(i.kg_u)}</td>
              <td className="p-2 text-right font-mono tabular-nums">{money(Number(i.costo_x) || 0)}</td>
              <td className="p-2 text-right font-mono tabular-nums">{i.precio_sugerido == null ? "—" : money(Number(i.precio_sugerido))}</td>
              <td className="p-2">{i.producto ?? `#${i.id_producto}`}</td>
            </tr>
          ))}
          {lista.items.length === 0 && (
            <tr><td colSpan={6} className="p-4 text-center text-sm text-muted">La lista no tiene renglones vinculados.</td></tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

// Drawer lateral con los renglones de la lista vigente.
function DrawerLista({ lista, etiquetaLista, onCerrar }: { lista: ListaActual; etiquetaLista: string; onCerrar: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/50" role="dialog" aria-modal="true" aria-label="Lista de precios">
      <div className="flex h-full w-full max-w-3xl flex-col border-l border-line bg-panel shadow-xl">
        <div className="flex items-start justify-between gap-3 border-b border-line p-3">
          <div className="min-w-0">
            <h2 className="truncate text-base font-bold">{etiquetaLista}</h2>
            <p className="text-xs text-muted">
              {lista.nombre_lista} · {lista.items.length} renglón{lista.items.length === 1 ? "" : "es"}
              {lista.costo_tipo ? ` · ${COSTO_TIPO[lista.costo_tipo] ?? lista.costo_tipo}` : ""}
            </p>
          </div>
          <button type="button" onClick={onCerrar} className={btn + " shrink-0"}>Cerrar</button>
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
        <p className="text-sm text-muted">Sin lista de precios cargada.</p>
      </section>
    );
  }
  // Etiqueta pedida por Ly: Raymundo · Eukanuba · 11/2026 (proveedor · marca · mes/año).
  const etiquetaLista = [nombreProveedor, lista.marca || lista.nombre_lista, mesAnio(lista.fecha_lista)].filter(Boolean).join(" · ");
  return (
    <section className="space-y-1">
      <p className={etiqueta}>Lista actual</p>
      <button type="button" onClick={() => setAbrir(true)} className="w-full rounded-lg border border-line bg-panel px-2 py-1.5 text-left text-sm hover:bg-hover">
        <span className="block font-semibold">{etiquetaLista}</span>
        <span className="block text-xs text-muted">
          {lista.nombre_lista} · {lista.items.length} renglón{lista.items.length === 1 ? "" : "es"}
          {lista.costo_tipo ? ` · ${COSTO_TIPO[lista.costo_tipo] ?? lista.costo_tipo}` : ""}
        </span>
      </button>
      <button type="button" onClick={() => setAbrir(true)} className="text-xs underline">Ver lista</button>
      {abrir && <DrawerLista lista={lista} etiquetaLista={etiquetaLista} onCerrar={() => setAbrir(false)} />}
    </section>
  );
}

type BorradorProv = {
  nombre_corto: string; web: string; email: string; telefono: string; celular: string;
  contacto: string; direccion: string; nota: string; drive_folder_id: string;
};

function FichaProveedor({ p, nombreProveedor }: { p: PanelProveedor; nombreProveedor: string }) {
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
      <span className="text-xs text-muted">{label}</span>
      <input value={b[k]} onChange={campo(k)} placeholder={placeholder} className={inputCls} />
    </label>
  );

  return (
    <div className="space-y-4">
      <section className="flex items-start gap-3">
        <div className="relative shrink-0">
          {(() => {
            const logo = p.logo_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={p.logo_url} alt={`Logo de ${p.razon_social}`} className="h-12 w-12 rounded-lg border border-line bg-white object-contain" />
            ) : (
              <span className="flex h-12 w-12 items-center justify-center rounded-lg border border-line bg-hover text-sm font-bold text-muted">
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
              className="mt-1 w-12 text-[10px] underline text-muted disabled:opacity-50">
              {logoSubiendo ? "…" : "Logo"}
            </button>
          )}
          <input ref={archivoLogo} type="file" accept="image/*" className="hidden" onChange={(e) => subirLogo(e.target.files?.[0])} />
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-base font-bold" title={p.razon_social}>{nombre}</h2>
          {p.nombre_corto && <p className="truncate text-xs text-muted">{p.razon_social}</p>}
          <p className="mt-0.5 text-xs text-muted">{p.estado ?? "—"}</p>
        </div>
        <button type="button" onClick={() => { setEditando((v) => !v); setError(null); }} className={btn + " shrink-0"}>
          {editando ? "Cancelar" : "Editar"}
        </button>
      </section>

      {error && <p className="rounded-md border border-neutral-500/30 bg-neutral-500/5 p-2 text-xs text-neutral-600">{error}</p>}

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
            <span className="text-xs text-muted">Nota</span>
            <textarea value={b.nota} onChange={campo("nota")} rows={2} className={inputCls} />
          </label>
          <button type="button" onClick={guardar} disabled={guardando} className={btnPrimary + " w-full"}>
            {guardando ? "Guardando…" : "Guardar cambios"}
          </button>
        </section>
      ) : (
        <section className="space-y-1 text-sm">
          <p className={etiqueta}>Datos</p>
          <dl className="space-y-1">
            <div className="flex justify-between gap-2"><dt className="text-muted">CUIT</dt><dd className="font-mono">{p.cuit ?? "—"}</dd></div>
            <div className="flex justify-between gap-2"><dt className="text-muted">Condición IVA</dt><dd>{p.condicion_iva ?? "—"}</dd></div>
            <div className="flex justify-between gap-2"><dt className="text-muted">Teléfono</dt><dd>{p.telefono ?? p.celular ?? "—"}</dd></div>
            <div className="flex justify-between gap-2"><dt className="text-muted">Contacto</dt><dd>{p.contacto ?? "—"}</dd></div>
            <div className="flex justify-between gap-2"><dt className="text-muted">Email</dt><dd className="truncate">{p.email ? <a className="underline" href={`mailto:${p.email}`}>{p.email}</a> : "—"}</dd></div>
            <div className="flex justify-between gap-2"><dt className="text-muted">Web</dt><dd className="truncate">{p.web ? <a className="underline" href={p.web.startsWith("http") ? p.web : `https://${p.web}`} target="_blank" rel="noopener noreferrer">{p.web}</a> : "—"}</dd></div>
            <div className="flex justify-between gap-2"><dt className="text-muted">Dirección</dt><dd className="text-right">{p.direccion ?? "—"}</dd></div>
            <div className="flex justify-between gap-2"><dt className="text-muted">Alta</dt><dd>{fechaHora(p.fecha_creacion)}</dd></div>
          </dl>
          {p.nota && <p className="rounded-md bg-hover p-2 text-xs text-muted">{p.nota}</p>}
        </section>
      )}

      <section className="space-y-1">
        <p className={etiqueta}>Cuenta corriente</p>
        <p className="text-sm">
          Saldo: <b className="tabular-nums">{p.saldo == null ? "—" : money(p.saldo)}</b>
        </p>
        <p className="text-xs text-muted">Fecha del saldo: {fechaHora(p.saldo_fecha)}</p>
      </section>

      <BloqueLista lista={p.lista} nombreProveedor={nombreProveedor} />

      <section className="space-y-1">
        <p className={etiqueta}>Carpeta</p>
        {drive ? (
          <a href={drive} target="_blank" rel="noopener noreferrer" className={btn + " inline-flex w-full items-center justify-center gap-2"}>
            📁 Abrir carpeta de Drive
          </a>
        ) : (
          <p className="text-sm text-muted">Sin carpeta de Drive configurada.</p>
        )}
      </section>
    </div>
  );
}

export default function ComprobantesTresPaneles(props: Props) {
  const { filas, panelProveedor, ...compProps } = props;
  const router = useRouter();
  const [movil, setMovil] = useState<"comprobante" | "lista" | "proveedor">("comprobante");
  const [movs, setMovs] = useState(false);
  const irA = (id: number) => { setMovs(false); router.push(`/panel/ingreso/comprobantes/${id}`); };

  const p = panelProveedor;
  const nombreProveedor = p.nombre_corto || p.razon_social;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 lg:hidden">
        <button type="button" onClick={() => setMovs(true)} className={btn}>☰ Movimientos</button>
        <div role="tablist" aria-label="Paneles" className="ml-auto flex rounded-lg border border-line p-0.5">
          {(["comprobante", "lista", "proveedor"] as const).map((t) => (
            <button key={t} type="button" role="tab" aria-selected={movil === t} onClick={() => setMovil(t)}
              className={`rounded-md px-3 py-1 text-xs font-semibold capitalize ${movil === t ? "bg-accent text-accent-fg" : "text-muted"}`}>
              {t}
            </button>
          ))}
        </div>
      </div>

      <div className="lg:grid lg:grid-cols-[300px_minmax(0,1fr)_320px] lg:items-start lg:gap-4">
        <aside className="hidden lg:sticky lg:top-4 lg:block lg:h-[calc(100vh-2rem)]">
          <div className="flex h-full flex-col rounded-xl border border-line bg-panel p-3">
            <GrillaMovimientos filas={filas} idActual={compProps.comp.id_comprobante} idProveedorActual={p.id_proveedor} onElegir={irA} />
          </div>
        </aside>

        <div className={`min-w-0 ${movil === "comprobante" ? "" : "hidden lg:block"}`}>
          <ComprobanteUnificado {...compProps} saldoProveedor={p.saldo} volverHref="/panel/ingreso/comprobantes" />
        </div>

        <aside className={`min-w-0 ${movil === "comprobante" ? "hidden lg:block" : ""}`}>
          <div className="space-y-4 rounded-xl border border-line bg-panel p-4 lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto">
            <div className={movil === "lista" ? "" : "hidden"}>
              <BloqueLista lista={p.lista} nombreProveedor={nombreProveedor} />
            </div>
            <div className={movil === "proveedor" ? "" : "hidden lg:block"}>
              <FichaProveedor p={p} nombreProveedor={nombreProveedor} />
            </div>
          </div>
        </aside>
      </div>

      {movs && (
        <div className="fixed inset-0 z-50 flex bg-black/50 p-3 lg:hidden" role="dialog" aria-modal="true" aria-label="Movimientos">
          <div className="flex min-h-0 w-full flex-col rounded-xl border border-line bg-panel p-3">
            <div className="mb-2 flex justify-end">
              <button type="button" onClick={() => setMovs(false)} className={btn}>Cerrar</button>
            </div>
            <GrillaMovimientos filas={filas} idActual={compProps.comp.id_comprobante} idProveedorActual={p.id_proveedor} onElegir={irA} />
          </div>
        </div>
      )}
    </div>
  );
}
