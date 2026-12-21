import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { usuarioActual } from "@/lib/supabase/server";
import { puede } from "@/lib/permisos";
import { COOKIE_CAJA, FaltaMigracion, asegurarConfig, cookieValida, hoyAR } from "@/lib/caja";
import Pin from "../mostrador/pin";
import Facturacion from "./facturacion";

export const metadata = { title: "Facturar | De Todo Un Poquito" };
export const dynamic = "force-dynamic";

const esFaltaTabla = (e: { code?: string } | null | undefined) =>
  e?.code === "42P01" || e?.code === "PGRST205";

// Misma caja y mismo PIN que /tablero/mostrador: solo cambia la pantalla (mostrador + facturación).
export default async function Page() {
  const { user, rol, nombre, permisos, sb } = await usuarioActual();
  if (!user) redirect("/login?next=/tablero/facturar");
  if (rol === "cliente") redirect("/");
  if (!puede(rol, permisos, "ventas")) redirect("/tablero");

  const fecha = hoyAR();
  const admin = rol === "administrador";

  let faltaMigracion = false;
  try {
    await asegurarConfig();
  } catch (e) {
    if (e instanceof FaltaMigracion) faltaMigracion = true;
    else throw e;
  }

  const store = await cookies();
  const desbloqueado = cookieValida(store.get(COOKIE_CAJA)?.value, fecha);

  if (!desbloqueado) {
    return <Pin admin={admin} faltaMigracion={faltaMigracion} />;
  }

  const [{ data: movs, error: errMovs }, { data: dia, error: errDia }] = await Promise.all([
    sb.from("caja_movimientos")
      .select("id,fecha,hora,importe,nota,usuario")
      .eq("fecha", fecha)
      .order("hora", { ascending: true })
      .order("id", { ascending: true }),
    sb.from("caja_dias").select("fondo").eq("fecha", fecha).maybeSingle(),
  ]);

  return (
    <Facturacion
      fecha={fecha}
      fondoInicial={Number(dia?.fondo ?? 0)}
      movimientos={(movs ?? []).map((m) => ({ ...m, importe: Number(m.importe) }))}
      nombre={nombre ?? ""}
      admin={admin}
      faltaMigracion={faltaMigracion || esFaltaTabla(errMovs) || esFaltaTabla(errDia)}
    />
  );
}
