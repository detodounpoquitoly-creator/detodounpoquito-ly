import { redirect } from "next/navigation";
import { usuarioActual } from "@/lib/supabase/server";
import { puede } from "@/lib/permisos";
import TableroApp, { type Baldosa } from "./tablero-app";

export default async function TableroPage() {
  const { user, rol, nombre, permisos } = await usuarioActual();
  if (!user) redirect("/login?next=/tablero");
  if (rol === "cliente") redirect("/");

  const admin = rol === "administrador";
  const todas: (Baldosa & { mostrar: boolean })[] = [
    {
      key: "usuarios",
      href: "/panel/usuarios",
      label: "Usuarios",
      descripcion: "Altas, roles y permisos del equipo",
      mostrar: admin,
    },
    {
      key: "deposito",
      href: "/panel/productos",
      label: "Depósito",
      descripcion: "Productos, precios y stock",
      mostrar: puede(rol, permisos, "productos") || puede(rol, permisos, "stock"),
    },
    {
      key: "mostrador",
      href: "/panel/ventas",
      label: "Mostrador",
      descripcion: "Venta de mostrador y pedidos web",
      mostrar: puede(rol, permisos, "ventas") || puede(rol, permisos, "pedidos"),
    },
    {
      key: "comprobante",
      href: "/panel/cargadedocumentos",
      label: "Cargar comprobante",
      descripcion: "Foto o archivo para el borrador",
      mostrar: admin,
    },
  ];

  const baldosas: Baldosa[] = todas
    .filter((b) => b.mostrar)
    .map((b) => ({ key: b.key, href: b.href, label: b.label, descripcion: b.descripcion }));

  return (
    <TableroApp
      baldosas={baldosas}
      nombre={nombre ?? "Equipo"}
      rol={rol ?? ""}
      modoInterno={process.env.MODO_INTERNO === "1"}
    />
  );
}
