import { redirect } from "next/navigation";
import { usuarioActual } from "@/lib/supabase/server";
import { puede } from "@/lib/permisos";
import TableroApp, { type Baldosa } from "./tablero-app";

export default async function TableroPage() {
  const { user, rol, nombre, permisos, sb } = await usuarioActual();
  if (!user) redirect("/login?next=/tablero");
  if (rol === "cliente") redirect("/");

  const todas: (Baldosa & { mostrar: boolean })[] = [
    {
      key: "deposito",
      href: "/tablero/deposito",
      label: "Depósito",
      descripcion: "Buscar, controlar y restar stock",
      mostrar: puede(rol, permisos, "productos") || puede(rol, permisos, "stock") || puede(rol, permisos, "ingreso"),
    },
    {
      key: "mostrador",
      href: "/tablero/mostrador",
      label: "Mostrador",
      descripcion: "Caja del día con PIN",
      mostrar: puede(rol, permisos, "ventas"),
    },
    {
      key: "comprobante",
      href: "/panel/cargadedocumentos",
      label: "Cargar comprobante",
      descripcion: "Foto o archivo para el borrador",
      mostrar: rol === "administrador",
    },
  ];

  const baldosas: Baldosa[] = todas
    .filter((b) => b.mostrar)
    .map((b) => ({ key: b.key, href: b.href, label: b.label, descripcion: b.descripcion }));

  // El cartel de «Cargar comprobante» elige el proveedor ahí mismo; solo hace falta si esa baldosa está visible.
  const verComprobante = baldosas.some((b) => b.key === "comprobante");
  const { data: provs } = verComprobante
    ? await sb.from("proveedores").select("id_proveedor,razon_social").order("razon_social")
    : { data: [] };

  return (
    <TableroApp
      baldosas={baldosas}
      nombre={nombre ?? "Equipo"}
      rol={rol ?? ""}
      modoInterno={process.env.MODO_INTERNO === "1"}
      proveedores={(provs ?? []) as { id_proveedor: number; razon_social: string }[]}
    />
  );
}
