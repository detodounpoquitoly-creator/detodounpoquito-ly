import { redirect } from "next/navigation";
import { usuarioActual } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import type { ImportacionSaphirus, ResumenSaphirus } from "@/lib/saphirus-stock";
import SaphirusStock from "./saphirus-stock";

export const dynamic = "force-dynamic";
export const metadata = { title: "Saphirus/Walker · Stock | De Todo Un Poquito" };

type ProductoPlantilla = { id_producto: number; nombre: string; marca: string | null; categoria: string; stock_actual: number };
type DatosAuditoria = { archivo?: string; resumen?: ResumenSaphirus };

const ACCIONES = [
  "SAPHIRUS_CATALOGO_PENDIENTE",
  "SAPHIRUS_CATALOGO_APROBANDO",
  "SAPHIRUS_CATALOGO_APROBADO",
  "SAPHIRUS_CATALOGO_PARCIAL",
  "SAPHIRUS_CATALOGO_RECHAZADO",
];

function estadoDe(accion: string): ImportacionSaphirus["estado"] {
  if (accion.endsWith("APROBANDO")) return "APROBANDO";
  if (accion.endsWith("APROBADO")) return "APROBADO";
  if (accion.endsWith("PARCIAL")) return "PARCIAL";
  if (accion.endsWith("RECHAZADO")) return "RECHAZADO";
  return "PENDIENTE";
}

export default async function Page() {
  const { user, rol, sb, nombre } = await usuarioActual();
  if (!user) redirect("/login");
  if (rol !== "administrador" && rol !== "vendedor") redirect("/panel");

  const admin = rol === "administrador";
  const [productosRes, importacionesRes] = await Promise.all([
    sb.from("productos")
      .select("id_producto,nombre,marca,categoria,stock_actual")
      .or("marca.ilike.%Saphirus%,marca.ilike.%Walker%,nombre.ilike.%Saphirus%,nombre.ilike.%Walker%")
      .order("nombre")
      .limit(500),
    (async () => {
      let query = supabaseAdmin().from("auditoria")
        .select("id_auditoria,accion,descripcion,usuario_responsable,fecha_registro,datos_nuevos")
        .in("accion", ACCIONES)
        .order("fecha_registro", { ascending: false })
        .limit(30);
      if (!admin) query = query.eq("usuario_responsable", user.email || "");
      return query;
    })(),
  ]);

  const importaciones: ImportacionSaphirus[] = (importacionesRes.data ?? []).map((r) => {
    const d = r.datos_nuevos as unknown as DatosAuditoria | null;
    return {
      id: r.id_auditoria,
      estado: estadoDe(r.accion),
      archivo: d?.archivo || r.descripcion,
      usuario: r.usuario_responsable,
      fecha: r.fecha_registro,
      resumen: d?.resumen || { filas: 0, validas: 0, invalidas: 0, unidades: 0 },
    };
  });

  return (
    <SaphirusStock
      admin={admin}
      nombre={nombre || user.email || ""}
      plantilla={(productosRes.data ?? []) as ProductoPlantilla[]}
      importacionesIniciales={importaciones}
    />
  );
}
