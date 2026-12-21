import { notFound, redirect } from "next/navigation";
import { usuarioActual } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { traerTodo } from "@/lib/supabase/todo";
import type { Fila } from "../lista-comprobantes";
import ComprobantesTresPaneles from "./tres-paneles";

export const metadata = { title: "Comprobante | De Todo Un Poquito" };
export const dynamic = "force-dynamic";

// Pantalla de tres paneles: movimientos (izquierda), comprobante (centro) y proveedor (derecha).
// La lista de movimientos se lee con el cliente de servicio porque la vista supera el timeout con RLS.
export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ aviso?: string; motivo?: string }> }) {
  const { rol, sb } = await usuarioActual();
  if (rol !== "administrador") redirect("/panel");

  const { id } = await params;
  const idComp = parseInt(id);
  if (!idComp) notFound();
  // Aviso que deja la carga cuando el lector no pudo leer el documento (hay que completar a mano).
  const sp = await searchParams;
  const aviso = sp.aviso === "lectura"
    ? `El documento se cargó pero no se pudo leer automáticamente: completá los datos y los renglones a mano.${sp.motivo ? ` Motivo: ${sp.motivo}` : ""}`
    : undefined;

  const { data: comp } = await sb.from("comprobantes_compra").select("*").eq("id_comprobante", idComp).maybeSingle();
  if (!comp) notFound();

  const admin = supabaseAdmin();
  const [{ data: items }, { data: proveedores }, catalogo, { data: filasGrid }, { data: cuentas }] = await Promise.all([
    sb.from("items_compra").select("*").eq("id_comprobante", idComp).order("id_item"),
    sb.from("proveedores")
      .select("id_proveedor,razon_social,cuit,condicion_iva,telefono,email,direccion,web,nombre_corto,logo_path,drive_folder_id,fecha_creacion,estado,celular,contacto,nota")
      .order("razon_social"),
    // Para vincular renglones a productos (nombre y código de barras: la cámara del renglón busca por código).
    traerTodo<{ id_producto: number; nombre: string; codigo_ean: string | null; codigo_interno: string | null }>((a, b) =>
      sb.from("productos").select("id_producto,nombre,codigo_ean,codigo_interno").eq("estado", "ACTIVO").order("id_producto").range(a, b)),
    admin.from("v_comprobantes_lista").select("*")
      .order("fecha_comprobante", { ascending: false }).order("id_comprobante", { ascending: false }).limit(1000),
    admin.from("cuentas_proveedor").select("id_proveedor,saldo_deuda,fecha_actualizacion"),
  ]);

  const prov = (proveedores ?? []).find((p) => p.id_proveedor === comp.id_proveedor);

  // Lista de precios vigente del proveedor (la más nueva) y sus renglones vinculados.
  const { data: lista } = await admin.from("listas_importadas")
    .select("id_lista_importada,nombre_lista,marca,costo_tipo,fecha_lista,archivo_path,id_archivo_drive")
    .eq("id_proveedor", comp.id_proveedor)
    .order("fecha_lista", { ascending: false }).order("id_lista_importada", { ascending: false })
    .limit(1).maybeSingle();

  const { data: itemsLista } = lista
    ? await admin.from("items_lista_importada")
        .select("id_item_lista,id_producto,codigo,descripcion,kg_u,costo_x,precio_sugerido,orden")
        .eq("id_lista_importada", lista.id_lista_importada).order("orden")
    : { data: [] };

  const ids = [...new Set((items ?? []).map((i) => i.id_producto).filter((x): x is number => !!x))];
  const [{ data: prodsBase }, { data: preciosProd }, { data: hijos }] = ids.length
    ? await Promise.all([
        sb.from("productos").select("id_producto,nombre,costo_base,descuento_pct,stock_actual").in("id_producto", ids),
        // Costo final actual (con descuentos e impuestos) para comparar con el costo final unitario del renglón.
        sb.from("precios").select("id_producto,costo_unitario").in("id_producto", ids),
        // Fraccionados de cada producto: la comparación muestra x250, x1, x3… solo si el producto se fracciona.
        sb.from("productos").select("id_producto_padre,cantidad_fraccion,tipo_fraccion").eq("es_fraccion", true).in("id_producto_padre", ids),
      ])
    : [{ data: [] }, { data: [] }, { data: [] }];
  const finalPorProd = new Map((preciosProd ?? []).map((p) => [p.id_producto, Number(p.costo_unitario) || 0]));
  const prods = (prodsBase ?? []).map((p) => ({
    ...p,
    costo_final: finalPorProd.get(p.id_producto) ?? null,
    fracciones: (hijos ?? [])
      .filter((h) => h.id_producto_padre === p.id_producto && Number(h.cantidad_fraccion) > 0)
      .map((h) => ({ cantidad: Number(h.cantidad_fraccion), tipo: h.tipo_fraccion as string | null }))
      .sort((a, b) => a.cantidad - b.cantidad),
  }));

  // Costo actual = costo base limpio X (productos.costo_base), comparable con el X del renglón.
  const costosComparables = (prods ?? []).map((p) => ({
    id_producto: p.id_producto,
    costo_unitario: Number(p.costo_base) || 0,
  }));

  // Imagen del borrador: se firma del lado del servidor (bucket privado, 10 minutos).
  let imagenUrl: string | null = null;
  if (comp.imagen_path) {
    const { data: firmada } = await admin.storage.from("comprobantes").createSignedUrl(comp.imagen_path, 600);
    imagenUrl = firmada?.signedUrl ?? null;
  }

  const logoUrl = prov?.logo_path ? admin.storage.from("portada").getPublicUrl(prov.logo_path).data.publicUrl : null;
  const cuenta = (cuentas ?? []).find((c) => c.id_proveedor === comp.id_proveedor);
  const idsLista = [...new Set((itemsLista ?? []).map((i) => i.id_producto))];
  const { data: prodsLista } = idsLista.length
    ? await admin.from("productos").select("id_producto,nombre").in("id_producto", idsLista)
    : { data: [] };
  const nombreProducto = new Map((prodsLista ?? []).map((p) => [p.id_producto, p.nombre]));

  return (
    <ComprobantesTresPaneles
      key={comp.id_comprobante}
      comp={comp}
      items={items ?? []}
      proveedor={prov?.razon_social ?? "—"}
      cuit={prov?.cuit ?? null}
      proveedores={proveedores ?? []}
      catalogo={catalogo.data ?? []}
      productos={prods ?? []}
      costos={costosComparables}
      imagenUrl={imagenUrl}
      aviso={aviso}
      filas={(filasGrid ?? []) as unknown as Fila[]}
      panelProveedor={{
        id_proveedor: comp.id_proveedor,
        razon_social: prov?.razon_social ?? "—",
        nombre_corto: prov?.nombre_corto ?? null,
        cuit: prov?.cuit ?? null,
        condicion_iva: prov?.condicion_iva ?? null,
        telefono: prov?.telefono ?? null,
        celular: prov?.celular ?? null,
        contacto: prov?.contacto ?? null,
        email: prov?.email ?? null,
        web: prov?.web ?? null,
        direccion: prov?.direccion ?? null,
        nota: prov?.nota ?? null,
        estado: prov?.estado ?? null,
        fecha_creacion: prov?.fecha_creacion ?? null,
        logo_url: logoUrl,
        drive_folder_id: prov?.drive_folder_id ?? null,
        saldo: cuenta ? Number(cuenta.saldo_deuda) : null,
        saldo_fecha: cuenta?.fecha_actualizacion ?? null,
        lista: lista
          ? {
              ...lista,
              items: (itemsLista ?? []).map((i) => ({ ...i, producto: nombreProducto.get(i.id_producto) ?? null })),
            }
          : null,
      }}
    />
  );
}
