import { redirect } from "next/navigation";

// Los pedidos web ahora son una pestaña de Ventas (igual que Drive): se conserva la ruta para enlaces viejos.
export default function Pedidos() {
  redirect("/panel/ventas?tab=pedidos");
}
