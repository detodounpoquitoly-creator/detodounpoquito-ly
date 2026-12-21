import { redirect } from "next/navigation";
import { usuarioActual } from "@/lib/supabase/server";
import { puede } from "@/lib/permisos";
import TableroApp, { type Baldosa } from "./tablero-app";

export default async function TableroPage() {
  const { user, rol, nombre, permisos } = await usuarioActual();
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
      key: "facturar",
      href: "/tablero/facturar",
      label: "Facturar",
      descripcion: "Mostrador + Mercado Pago y Clover",
      mostrar: puede(rol, permisos, "ventas"),
    },
    {
      key: "comprobante",
      href: "/cargadedocumentos",
      label: "Cargar comprobante",
      descripcion: "Foto o archivo para el borrador",
      mostrar: rol === "administrador",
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
