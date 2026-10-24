import { redirect } from "next/navigation";

// La vista de stock se unificó con la de productos (app/panel/productos): se conserva la ruta para enlaces viejos.
export default function Stock() {
  redirect("/panel/productos");
}
