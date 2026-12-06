"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import FechaCompacta from "@/components/panel/FechaCompacta";
import ProductoForm from "@/components/panel/ProductoForm";
import { propagarDependientes } from "@/lib/costo-cliente";
import { supabaseBrowser } from "@/lib/supabase/client";
import { traerTodo } from "@/lib/supabase/todo";
import { CATALOGOS, type ColumnaConfig } from "@/lib/vistas-columnas";
import { seccionesDe, nombreSeccion } from "@/lib/secciones-tienda";
import { useColumnas } from "@/lib/use-columnas";
import { calcular, IVA_DEFAULT, precioConMargen, ivaDeProducto } from "@/lib/calculos-costos";
import { costoFraccion, margenSugerido, opcionesPresentacion, precioFraccion, precioReventaCentena } from "@/lib/reglas-precios";

type Prod = Record<string, unknown>;
const n = (v: unknown) => Number(v ?? 0);
const f = (v: unknown) => new Date(String(v)).toLocaleDateString("es-AR");
const fh = (v: unknown) => v ? new Date(String(v)).toLocaleString("es-AR") : "—";
const money = (v: number) => v.toLocaleString("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 2 });

export default function ProductoVista({ rol }: { rol: string }) {
  const router = useRouter();
  const { columnas, cargando: cargandoCols } = useColumnas("producto");
  // "Pública" la ven todos; "Solo admin" queda oculta para vendedores.
  const cols = columnas.filter((c) => c.visibilidad !== "privada" || rol === "administrador");
  const [filas, setFilas] = useState<Prod[]>([]);
  const [cargando, setCargando] = useState(true);
  const [rev, setRev] = useState(0); // al guardar costos, imagen, fracciones o borrar, se vuelve a leer toda la tabla
  const [msg, setMsg] = useState("");
  const [nuevo, setNuevo] = useState(false); // alta de producto con el formulario único (components/panel/ProductoForm)
  const [q, setQ] = useState("");
  // Ly: editor de imagen compacto y casillas de fracciones (x1/x3/x5) en la grilla.
  const [imgEdit, setImgEdit] = useState<number | null>(null);
  const [fracPreview, setFracPreview] = useState<{ x: Prod; n: number } | null>(null);
  const [margenes, setMargenes] = useState<{ categoria: string; presentacion: string; margen: number }[]>([]);

  useEffect(() => {
    let vivo = true;
    const sb = supabaseBrowser();
    (async () => {
      const [p, pr, of, sug, al, mg] = await Promise.all([
        traerTodo<Prod>((a, b) => sb.from("productos").select("*").order("nombre").range(a, b)),
        traerTodo<Prod>((a, b) => sb.from("precios").select("*").range(a, b)),
        traerTodo<Prod>((a, b) => sb.from("ofertas").select("id_producto,precio_oferta,activa,desde,hasta").range(a, b)),
        traerTodo<Prod>((a, b) => sb.from("v_compra_sugerida").select("id_producto,sugerido").range(a, b)),
        traerTodo<Prod>((a, b) => sb.from("alias_producto_proveedor").select("id_alias,id_producto,id_proveedor,descripcion_original").order("id_alias").range(a, b)),
        sb.from("margenes_categoria").select("categoria,presentacion,margen"),
      ]);
      const margenes = (mg.data ?? []) as { categoria: string; presentacion: string; margen: number }[];
      if (!vivo) return;
      setMargenes(margenes);
      const precios = new Map((pr.data ?? []).map((x) => [n(x.id_producto), x]));
      const ofertas = new Map((of.data ?? []).filter((o) => !!o.activa).map((o) => [n(o.id_producto), n(o.precio_oferta)]));
      const comprar = new Map((sug.data ?? []).map((x) => [n(x.id_producto), n(x.sugerido)]));
      const prov = new Map<number, number>();
      // El proveedor del producto es el de su primer alias; "Nombre en el Proveedor" es la descripción de ese alias.
      const nombreProv = new Map<number, string>();
      const aliasId = new Map<number, number>();
      for (const a of (al.data ?? [])) if (a.id_producto && a.id_proveedor && !prov.has(n(a.id_producto))) {
        prov.set(n(a.id_producto), n(a.id_proveedor));
        nombreProv.set(n(a.id_producto), String(a.descripcion_original ?? ""));
        aliasId.set(n(a.id_producto), n(a.id_alias));
      }
      const porId = new Map((p.data ?? []).map((x) => [n(x.id_producto), x]));
      setFilas((p.data ?? []).map((x) => {
        const id = n(x.id_producto);
        const pre = precios.get(id) ?? {};
        const costo = n(pre.costo_unitario);
        const dto = n(x.descuento_pct);
        const padre = x.id_producto_padre != null ? porId.get(n(x.id_producto_padre)) : null;
        const seccion = String(x.seccion ?? "").trim() || (nombreSeccion(seccionesDe(x as { nombre: string; marca?: string | null; categoria?: string | null })[0] ?? "") ?? "");
        const base = n(x.costo_base ?? pre.costo_unitario); // X = sin dto/IVA/percepciones
        const iva = ivaDeProducto(x);
        const esHijo = padre != null;
        const calc = esHijo ? null : calcular({ X: base, descPct: dto, ivaPct: iva, piibbPct: n(x.percepcion_pct), pivaPct: n(x.retencion_pct) });
        // Hijo: su Total sale del Total del padre prorrateado (Y/contenido×fracción), no de su X propio.
        const Ypadre = esHijo ? calcular({
          X: n(padre.costo_base ?? 0), descPct: n(padre.descuento_pct),
          ivaPct: ivaDeProducto(padre),
          piibbPct: n(padre.percepcion_pct), pivaPct: n(padre.retencion_pct),
        }).total : 0;
        const total = esHijo ? costoFraccion(Ypadre, n(padre.cantidad_fraccion), n(x.cantidad_fraccion)) : calc!.total;
        const margen = margenSugerido(margenes, {
          categoria: String(x.categoria ?? ""), es_fraccion: esHijo ? true : !!x.es_fraccion,
          tipo_fraccion: x.tipo_fraccion ? String(x.tipo_fraccion) : null,
          cantidad_fraccion: x.cantidad_fraccion == null ? null : Number(x.cantidad_fraccion),
        });
        const publCalc = margen != null ? precioConMargen(total, margen) : 0;
        const revCalc = margen != null ? precioReventaCentena(publCalc, String(x.categoria ?? "")) : 0;
        return {
          ...x,
          _precio_publico: n(pre.precio_publico),
          _precio_reventa: n(pre.precio_reventa),
          _marg_pub: margen ?? n(pre.margen_publico),
          _marg_rev: n(pre.margen_reventa),
          _precio_oferta: ofertas.get(id) ?? 0,
          _comprar: comprar.get(id) ?? 0,
          _id_proveedor: prov.get(id) ?? 0,
          _nombre_proveedor: nombreProv.get(id) ?? "",
          _alias_id: aliasId.get(id) ?? 0,
          // MargOfe: margen de la oferta sobre el costo total (para crear ofertas).
          _marg_ofe: (ofertas.get(id) ?? 0) > 0 && total > 0 ? Math.round(((ofertas.get(id) ?? 0) / total - 1) * 10000) / 100 : null,
          _costo: base,
          _iva_pct: iva,
          _imp_desc: calc?.impDesc ?? 0,
          _imp_iva: calc?.impIva ?? 0,
          _imp_piibb: calc?.impIIBB ?? 0,
          _imp_piva: calc?.impPiva ?? 0,
          _total: total,
          _publico_calc: publCalc,
          _reventa_calc: revCalc,
          // Ly: imagen efectiva (propia, opción o del padre), sección derivada del nombre y stock del padre en hijos.
          _imagen: x.imagen_url || (x as Record<string, unknown>).imagen_url_opcion || (padre ? (padre as Record<string, unknown>).imagen_url ?? (padre as Record<string, unknown>).imagen_url_opcion ?? null : null) || null,
          _seccion: seccion,
          _stock: padre != null ? n(padre.stock_actual) : n(x.stock_actual),
          _es_hijo: padre != null,
        };
      }));
      setCargando(false);
    })();
    return () => { vivo = false; };
  }, [rev]);

  const defs = useMemo(() => new Map(CATALOGOS.producto.map((d) => [d.key, d])), []);
  const visibles = filas.filter((x) => !q || String(x.nombre ?? "").toLowerCase().includes(q.toLowerCase()) || String(x.codigo_interno ?? "").toLowerCase().includes(q.toLowerCase()));

  // Columnas editables: tabla/campo donde se guarda. Calculadas y auditoría nunca se editan.
  const EDITABLE: Record<string, { tabla: "productos" | "precios" | "alias"; campo: string; tipo?: "number" | "date" | "bool" }> = {
    nombre_proveedor: { tabla: "alias", campo: "descripcion_original" },
    id_marca: { tabla: "productos", campo: "marca" },
    id_categoria: { tabla: "productos", campo: "categoria" },
    id_unid_med: { tabla: "productos", campo: "tipo_fraccion" },
    sku: { tabla: "productos", campo: "codigo_interno" },
    producto: { tabla: "productos", campo: "nombre" },
    descripcion: { tabla: "productos", campo: "descripcion" },
    ean: { tabla: "productos", campo: "codigo_ean" },
    costo: { tabla: "precios", campo: "costo_unitario", tipo: "number" },
    descuento: { tabla: "productos", campo: "descuento_pct", tipo: "number" },
    iva: { tabla: "productos", campo: "iva_pct", tipo: "number" },
    piibb: { tabla: "productos", campo: "percepcion_pct", tipo: "number" },
    piva: { tabla: "productos", campo: "retencion_pct", tipo: "number" },
    stmin: { tabla: "productos", campo: "stock_minimo", tipo: "number" },
    stock: { tabla: "productos", campo: "stock_actual", tipo: "number" },
    vencimiento: { tabla: "productos", campo: "vencimiento", tipo: "date" },
    cantidad: { tabla: "productos", campo: "cantidad_fraccion", tipo: "number" },
    unid_factor: { tabla: "productos", campo: "cantidad_fraccion", tipo: "number" },
    web: { tabla: "productos", campo: "visible_web", tipo: "bool" },
    imagen: { tabla: "productos", campo: "imagen_url" },
    id_seccion: { tabla: "productos", campo: "seccion" },
    precio_publico: { tabla: "precios", campo: "precio_publico", tipo: "number" },
    precio_reventa: { tabla: "precios", campo: "precio_reventa", tipo: "number" },
    estado: { tabla: "productos", campo: "estado" },
    insumo: { tabla: "productos", campo: "es_insumo", tipo: "bool" },
  };

  // Ly: al editar X o cualquier porcentaje se recalcula TODO con la fórmula única y se escribe el Total en costo_unitario.
  const COMPONENTES = ["costo", "descuento", "iva", "piibb", "piva"] as const;
  async function guardarCelda(x: Prod, cfg: ColumnaConfig, valor: string | boolean) {
    const ed = EDITABLE[cfg.key];
    if (!ed) return;
    // Precio público / reventa: se guarda el precio que escribís (no se recalcula con el margen) y se actualiza su margen.
    if (cfg.key === "precio_publico" || cfg.key === "precio_reventa") {
      const precio = Number(String(valor).replace(",", "."));
      if (!Number.isFinite(precio) || precio < 0 || String(valor).trim() === "") { setMsg("Precio inválido"); return; }
      const id = n(x.id_producto);
      const sb = supabaseBrowser();
      const { data: pr } = await sb.from("precios").select("costo_unitario").eq("id_producto", id).maybeSingle();
      const total = n(pr?.costo_unitario);
      const esPub = cfg.key === "precio_publico";
      const campos: Record<string, number | string> = esPub
        ? { precio_publico: precio, ...(total > 0 && precio > 0 ? { margen_publico: Math.round((precio / total - 1) * 10000) / 100 } : {}) }
        : { precio_reventa: precio, ...(total > 0 && precio > 0 ? { margen_reventa: Math.round((precio / total - 1) * 10000) / 100 } : {}) };
      const q = pr
        ? await sb.from("precios").update({ ...campos, fecha_actualizacion: new Date().toISOString() }).eq("id_producto", id).select("id_producto")
        : await sb.from("precios").insert({ id_producto: id, ...campos }).select("id_producto");
      if (q.error) { setMsg(q.error.message); return; }
      if (!q.data?.length) { setMsg("No se pudo guardar el precio (sin permiso o producto inexistente)."); return; }
      setFilas((fs) => fs.map((f) => n(f.id_producto) === id ? { ...f, [esPub ? "_precio_publico" : "_precio_reventa"]: precio } : f));
      setMsg(`${String(x.nombre)} · ${esPub ? "precio público" : "precio de reventa"} guardado: ${money(precio)}`);
      return;
    }
    if ((COMPONENTES as readonly string[]).includes(cfg.key)) {
      const v = (k: string) => n(x[k] as number);
      const payload = {
        id_producto: n(x.id_producto),
        X: cfg.key === "costo" ? Number(valor) : v("_costo"),
        descPct: cfg.key === "descuento" ? Number(valor) : v("descuento_pct"),
        ivaPct: cfg.key === "iva" ? Number(valor) : v("_iva_pct"),
        piibbPct: cfg.key === "piibb" ? Number(valor) : v("percepcion_pct"),
        pivaPct: cfg.key === "piva" ? Number(valor) : v("retencion_pct"),
      };
      const r = await fetch("/api/admin/productos/recalcular", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
      });
      const j = await r.json().catch(() => ({}));
      setMsg(r.ok
        ? `${String(x.nombre)} · Total ${money(j.total)} → costo actualizado · P. público ${money(j.publico ?? 0)}`
        : (j.error ?? "No se pudo recalcular"));
      if (r.ok) setRev((v) => v + 1);
      return;
    }
    // Nombre en el Proveedor: se guarda en el alias del producto con su proveedor (lo usa la búsqueda de listas).
    if (cfg.key === "nombre_proveedor") {
      const nombre = String(valor).trim();
      const idProv = n(x._id_proveedor);
      if (!idProv) { setMsg("El producto no tiene proveedor: elegilo primero."); return; }
      if (!nombre) { setMsg("El nombre en el proveedor no puede quedar vacío."); return; }
      const sb = supabaseBrowser();
      const idAlias = n(x._alias_id);
      // Se actualiza por el id del alias (no por su nombre anterior) y se confirma que una fila cambió de verdad.
      const res = idAlias
        ? await sb.from("alias_producto_proveedor").update({ descripcion_original: nombre }).eq("id_alias", idAlias).select("id_alias")
        : await sb.from("alias_producto_proveedor").insert({ id_producto: n(x.id_producto), id_proveedor: idProv, descripcion_original: nombre, usuario_responsable: "vista producto" }).select("id_alias");
      if (res.error) { setMsg(res.error.message); return; }
      if (!res.data?.length) { setMsg("No se pudo guardar el nombre en el proveedor (sin permiso o alias inexistente)."); return; }
      const nuevoId = n(res.data[0].id_alias);
      setFilas((fs) => fs.map((f) => n(f.id_producto) === n(x.id_producto) ? { ...f, _nombre_proveedor: nombre, _alias_id: nuevoId } : f));
      setMsg(`${String(x.nombre)} · nombre en el proveedor guardado`);
      return;
    }
    const v = ed.tipo === "number" ? Number(valor) : valor;
    // Ly: toda modificación de stock desde la web es una CONFIRMACIÓN (marca stock_confirmado_at
    // y registra el movimiento), no un update directo. Así se van confirmando los productos a medida que se cargan.
    if (cfg.key === "stock") {
      const { error } = await supabaseBrowser().rpc("confirmar_stock_real", {
        p_id_producto: n(x.id_producto), p_cantidad: Number(v), p_nota: "Conteo desde vista Producto",
      });
      setMsg(error ? error.message : `${String(x.nombre)} · stock confirmado`);
      return;
    }
    if (ed.tabla === "alias") return;
    const { error } = await supabaseBrowser().from(ed.tabla).update({ [ed.campo]: v }).eq("id_producto", n(x.id_producto));
    // Cambió el contenido de un padre o la cantidad de un hijo: se recalcula el costo de los hijos (sin tocar los precios cargados).
    if (!error && ed.campo === "cantidad_fraccion") { await propagarDependientes(n(x.id_producto)); setRev((r) => r + 1); }
    setMsg(error ? error.message : `${String(x.nombre)} · guardado`);
  }

  async function subirImagen(x: Prod, file: File | undefined) {
    if (!file) return;
    const fd = new FormData();
    fd.append("archivo", file);
    fd.append("id_producto", String(n(x.id_producto)));
    const r = await fetch("/api/admin/productos/imagen", { method: "POST", body: fd });
    const j = await r.json().catch(() => ({}));
    setMsg(r.ok ? "Imagen cargada." : (j.error ?? "No se pudo cargar"));
    if (r.ok) { setImgEdit(null); setRev((v) => v + 1); }
  }

  const hijosPorPadre = useMemo(() => {
    const m = new Map<number, Set<number>>();
    for (const f of filas) {
      if (f.id_producto_padre && f.cantidad_fraccion) {
        if (!m.has(n(f.id_producto_padre))) m.set(n(f.id_producto_padre), new Set());
        m.get(n(f.id_producto_padre))!.add(Number(f.cantidad_fraccion));
      }
    }
    return m;
  }, [filas]);

  async function crearFraccion() {
    if (!fracPreview) return;
    const { x, n: cant } = fracPreview;
    setFracPreview(null);
    const pr = precioFraccion(margenes, {
      totalPadre: n(x._total), contenido: n(x.cantidad_fraccion), n: cant,
      categoria: String(x.categoria ?? ""), tipo: x.tipo_fraccion ? String(x.tipo_fraccion) : null,
    });
    const r = await fetch("/api/stock/nuevo", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fraccion: { nombre: `${String(x.nombre).trim()} — x${cant}${x.tipo_fraccion ? " " + String(x.tipo_fraccion) : ""}`, cantidad: cant, costo: pr.costo, precioPublico: pr.precio, precioReventa: pr.reventa },
        id_producto_padre: n(x.id_producto),
      }),
    });
    const j = await r.json().catch(() => ({}));
    setMsg(r.ok ? `Presentación x${cant} creada.` : (j.error ?? "No se pudo crear"));
    if (r.ok) setRev((v) => v + 1);
  }

  function celdaEditable(x: Prod, cfg: ColumnaConfig): React.ReactNode {
    const ed = EDITABLE[cfg.key];
    // Una columna calculada o de auditoría no se edita: se muestra su valor, no un guion.
    if (!ed) return celda(cfg.key, x);
    const valor = x[cfg.key === "costo" ? "_costo" : cfg.key === "precio_publico" ? "_precio_publico" : cfg.key === "precio_reventa" ? "_precio_reventa" : ({
      sku: "codigo_interno", producto: "nombre", descripcion: "descripcion", ean: "codigo_ean", descuento: "descuento_pct",
      iva: "iva_pct", piibb: "percepcion_pct", piva: "retencion_pct", stmin: "stock_minimo", stock: "_stock",
      vencimiento: "vencimiento", cantidad: "cantidad_fraccion", unid_factor: "cantidad_fraccion", web: "visible_web",
      id_seccion: "_seccion", estado: "estado", insumo: "es_insumo", imagen: "imagen_url", nombre_proveedor: "_nombre_proveedor",
      id_marca: "marca", id_categoria: "categoria", id_unid_med: "tipo_fraccion",
    } as Record<string, string>)[cfg.key] ?? cfg.key];
    // Los campos de texto largos (nombre, descripción…) necesitan lugar para leerse completos al editar.
    const ANCHO: Record<string, string> = {
      producto: "min-w-80", descripcion: "min-w-72", nombre_proveedor: "min-w-64", id_marca: "min-w-40", id_categoria: "min-w-40", ean: "min-w-40", sku: "min-w-28",
    };
    const inputCls = `w-full ${ANCHO[cfg.key] ?? "min-w-24"} rounded border border-line bg-panel px-1 py-0.5 font-mono text-xs`;
    if (cfg.key === "imagen") {
      const id = n(x.id_producto);
      const url = x._imagen ? String(x._imagen) : null;
      if (imgEdit !== id) return (
        <button type="button" onClick={() => setImgEdit(id)} title="Cargar URL o subir imagen"
          className="rounded border border-line bg-panel p-0.5 hover:bg-hover">
          <img src={url || "/logo-sin-fondo.png"} alt="Imagen de producto" className="size-10 rounded object-contain" />
        </button>
      );
      return (
        <span className="flex flex-col gap-1" onClick={(e) => e.stopPropagation()}>
          <img src={url || "/logo-sin-fondo.png"} alt="" className="size-10 rounded object-contain" />
          <input key={`url-${id}`} defaultValue={x.imagen_url ? String(x.imagen_url) : ""} placeholder="URL de imagen"
            className="w-44 rounded border border-line bg-panel px-1 py-0.5 text-[10px]"
            onBlur={(e) => guardarCelda(x, cfg, e.target.value)} />
          <input type="file" accept="image/*" className="w-44 text-[10px]" onChange={(e) => subirImagen(x, e.target.files?.[0])} />
          <button type="button" onClick={() => setImgEdit(null)} className="text-[10px] underline">Cerrar</button>
        </span>
      );
    }
    if (cfg.key === "id_fracciones") return celda("id_fracciones", x);
    if (cfg.key === "id_seccion") {
      const actual = String(x._seccion ?? "");
      const seccionesOpc = CATALOGOS.producto.filter((s) => ["alimentos","cachorros","perros","gatos","gatitos","otros","accesorios","hogar","jardin","pileta","saphirus","walker"].includes(s.key)).map((s) => s.label);
      const opcs = actual && !seccionesOpc.includes(actual) ? [actual, ...seccionesOpc] : seccionesOpc;
      return (
        <select key={`sec-${n(x.id_producto)}`} value={actual} onChange={(e) => guardarCelda(x, cfg, e.target.value)} className={inputCls}>
          <option value="">—</option>
          {opcs.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      );
    }
    if (cfg.key === "stock" && x._es_hijo) return <span title="Stock del producto padre">{n(valor)}</span>;
    if (ed.tipo === "bool") return (
      <input type="checkbox" checked={!!valor} onChange={(e) => guardarCelda(x, cfg, e.target.checked)} />
    );
    if (cfg.key === "vencimiento") return (
      <FechaCompacta valor={valor ? String(valor).slice(0, 10) : null} onGuardar={(iso) => guardarCelda(x, cfg, iso)} />
    );
    if (ed.campo === "estado") return (
      <select defaultValue={String(valor ?? "")} onChange={(e) => guardarCelda(x, cfg, e.target.value)} className={inputCls}>
        <option value="ACTIVO">Activo</option><option value="INACTIVO">Inactivo</option>
      </select>
    );
    // El texto se muestra COMPLETO (solo las fechas se cortan a AAAA-MM-DD) y solo se guarda si el valor cambió:
    // antes un clic y salir del campo guardaba el texto cortado a 10 caracteres.
    const base = valor == null ? "" : ed.tipo === "date" ? String(valor).slice(0, 10) : String(valor);
    return <input key={`${n(x.id_producto)}-${cfg.key}-${base}`} type={ed.tipo === "number" ? "number" : ed.tipo === "date" ? "date" : "text"}
      defaultValue={base} onBlur={(e) => { if (e.target.value !== base) guardarCelda(x, cfg, e.target.value); }}
      onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} className={inputCls} />;
  }

  async function borrar(x: Prod) {
    if (!window.confirm(`¿Borrar ${String(x.nombre)}? Solo se puede si no tiene movimientos.`)) return;
    const r = await fetch("/api/admin/productos/eliminar", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id_producto: n(x.id_producto) }),
    });
    const j = await r.json().catch(() => ({}));
    setMsg(r.ok ? "Producto borrado." : (j.error ?? "No se pudo borrar"));
    if (r.ok) setRev((v) => v + 1);
  }

  // Las celdas son valores o JSX según la columna.
  function celda(key: string, x: Prod): any {
    const v = (k: string) => x[k];
    switch (key) {
      case "sku": return v("codigo_interno");
      case "id_producto": return n(v("id_producto"));
      case "producto": return <span className="font-medium">{String(v("nombre") ?? "")}</span>;
      case "costo": return money(n(v("_costo")));
      case "descuento": return `${n(v("descuento_pct"))}%`;
      case "imp_desc": return money(n(v("_imp_desc")));
      case "iva": return `${n(v("_iva_pct"))}%`;
      case "imp_iva": return money(n(v("_imp_iva")));
      case "piibb": return `${n(v("percepcion_pct"))}%`;
      case "imp_piibb": return money(n(v("_imp_piibb")));
      case "piva": return `${n(v("retencion_pct"))}%`;
      case "imp_piva": return money(n(v("_imp_piva")));
      case "total": return money(n(v("_total")));
      case "stmin": return n(v("stock_minimo"));
      case "ingresos": return money(n(v("ingresos_base")));
      case "stock": return <span title={v("_es_hijo") ? "Stock del producto padre" : undefined}>{n(v("_stock"))}</span>;
      case "stock_confirmado": return fh(v("stock_confirmado_at"));
      case "vencimiento": return <FechaCompacta valor={v("vencimiento") ? String(v("vencimiento")).slice(0, 10) : null} />;
      case "compra": return n(v("_comprar")) || "—";
      case "id_proveedor": return n(v("_id_proveedor")) || "—";
      case "id_marca": return v("marca") || "—";
      case "id_categoria": return v("categoria") || "—";
      case "marg_pub": return `${n(v("_marg_pub"))}%`;
      case "marg_rev": return `${n(v("_marg_rev"))}%`;
      case "margofe": return v("_marg_ofe") != null ? `${n(v("_marg_ofe"))}%` : "—";
      case "cantidad": return n(v("cantidad_fraccion")) || "—";
      case "id_unid_med": return v("tipo_fraccion") || "—";
      case "id_fracciones": {
        if (x.id_producto_padre) return "hija";
        const base = n(x.cantidad_fraccion);
        if (!base) return <span className="text-xs text-muted">Carga la Cantidad para fraccionar</span>;
        const existentes = hijosPorPadre.get(n(x.id_producto)) ?? new Set<number>();
        return (
          <span className="flex flex-wrap items-center gap-2 text-xs">
            {opcionesPresentacion(String(x.categoria ?? ""), base).map((nn) => (
              <label key={nn} className="flex items-center gap-0.5" title={existentes.has(nn) ? `x${nn} ya creado` : `Crear presentación x${nn}`}>
                <input type="checkbox" checked={existentes.has(nn)} onChange={() => { if (!existentes.has(nn)) setFracPreview({ x, n: nn }); }} /> x{nn}
              </label>
            ))}
          </span>
        );
      }
      case "unid_factor": return n(v("cantidad_fraccion")) || "—";
      case "web": return v("visible_web") ? "Sí" : "No";
      case "imagen": return <img src={v("_imagen") ? String(v("_imagen")) : "/logo-sin-fondo.png"} alt="" className="size-10 rounded object-contain" />;
      case "id_seccion": return v("_seccion") || "—";
      case "descripcion": return <span className="max-w-48 truncate block" title={String(v("descripcion") ?? "")}>{String(v("descripcion") ?? "") || "—"}</span>;
      case "precio_publico": return <span title={`Calculado: ${money(n(v("_publico_calc")))}`}>{money(n(v("_precio_publico")))}</span>;
      case "precio_reventa": return <span title={`Calculado: ${money(n(v("_reventa_calc")))}`}>{money(n(v("_precio_reventa")))}</span>;
      case "precio_oferta": return n(v("_precio_oferta")) ? money(n(v("_precio_oferta"))) : "—";
      case "ean": return v("codigo_ean") || "—";
      case "ultima_modificacion": return fh(v("fecha_actualizacion"));
      case "usuario": return v("usuario_actualizacion") || "—";
      case "estado": return v("estado") === "ACTIVO" ? "Sí" : "No";
      case "fecha_alta": return v("fecha_alta") ? f(v("fecha_alta")) : "—";
      case "borrar_editar": return (
        <span className="flex gap-2 whitespace-nowrap">
          <Link className="underline" href={`/panel/productos?q=${encodeURIComponent(String(v("codigo_interno") ?? ""))}`}>Editar</Link>
          <button className="underline text-neutral-600" onClick={() => borrar(x)}>Borrar</button>
        </span>
      );
      case "insumo": return v("es_insumo") ? "Sí" : "No";
      case "nombre_proveedor": return String(v("_nombre_proveedor") ?? "") || "—";
      default: return "—";
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold">Producto · vista nueva</h1>
          <p className="text-sm text-muted">Columnas según el armador del Laboratorio.</p>
        </div>
        <div className="flex items-center gap-3">
          {rol === "administrador" && (
            <button type="button" onClick={() => setNuevo(true)} className="rounded-md bg-accent px-3 py-2 text-sm font-semibold text-accent-fg hover:bg-accent/90">+ Nuevo producto</button>
          )}
          <Link href="/panel/laboratorio/vistas" className="text-sm underline">Armar columnas →</Link>
        </div>
      </div>
      {nuevo && rol === "administrador" && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="max-h-[90vh] w-full max-w-2xl space-y-4 overflow-y-auto rounded-lg border border-line bg-panel p-4">
            <h2 className="text-lg font-semibold">Nuevo producto</h2>
            {/* Mismo formulario único que Productos; la API /api/stock/nuevo vuelve a validar permisos y datos en el servidor. */}
            <ProductoForm vista="gestion" verMargenes
              onCancelar={() => setNuevo(false)}
              onListo={() => { setNuevo(false); setMsg("Producto creado."); setRev((v) => v + 1); }} />
          </div>
        </div>
      )}
      {msg &&<p className="rounded border border-line bg-panel p-2 text-sm">{msg}</p>}
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar producto o SKU…"
        className="w-full max-w-sm rounded-md border border-line bg-panel px-3 py-2 text-sm" />
      {cargandoCols || cargando ? <p className="text-sm text-muted">Cargando…</p>
      : cols.length === 0 ? (
        <div className="rounded-xl border border-line bg-panel p-6 text-sm text-muted">
          No hay columnas activas. Elegí las columnas en el{" "}
          <Link href="/panel/laboratorio/vistas" className="underline">armador de vistas</Link> y Guardá.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-line bg-panel">
          <table className="w-full text-xs">
            <thead className="bg-hover/60"><tr>
              {cols.map((c) => <th key={c.key} className="whitespace-nowrap p-2 text-left font-semibold text-muted">{defs.get(c.key)?.label ?? c.key}</th>)}
            </tr></thead>
            <tbody>
              {visibles.slice(0, 300).map((x, i) => (
                <tr key={i} className="border-t border-line hover:bg-hover/30">
                  {cols.map((c) => <td key={c.key} className="whitespace-nowrap p-2 font-mono">
                    {c.editable ? celdaEditable(x, c) : celda(c.key, x)}
                  </td>)}
                </tr>
              ))}
            </tbody>
          </table>
          {visibles.length > 300 && <p className="p-2 text-xs text-muted">Mostrando 300 de {visibles.length} productos.</p>}
        </div>
      )}
      {fracPreview && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4" onClick={() => setFracPreview(null)}>
          <div className="w-full max-w-md space-y-3 rounded-xl border border-line bg-panel p-5" onClick={(e) => e.stopPropagation()}>
            <h2 className="text-lg font-semibold">Crear presentación x{fracPreview.n}</h2>
            <p className="text-sm text-muted">{String(fracPreview.x.nombre)} · Cantidad base {n(fracPreview.x.cantidad_fraccion)}</p>
            <button onClick={crearFraccion} className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-fg">Crear presentación</button>
            <button onClick={() => setFracPreview(null)} className="ml-2 text-sm underline">Cancelar</button>
          </div>
        </div>
      )}
    </div>
  );
}
