import { NextResponse, type NextRequest } from "next/server";
import { cookies } from "next/headers";
import { usuarioActual } from "@/lib/supabase/server";
import { puede } from "@/lib/permisos";
import { COOKIE_CAJA, FaltaMigracion, cambiarPin, firmar, hoyAR, verificarPin } from "@/lib/caja";

const PIN_OK = /^\d{4,8}$/;
// La cookie del desbloqueo cubre toda /tablero: la caja se comparte entre
// /tablero/mostrador y /tablero/facturar (mismo PIN, un solo ingreso).
const COOKIE_PATH = "/tablero";

// POST /api/caja/pin  { pin }  -> desbloquea la caja por 12 h.
export async function POST(req: NextRequest) {
  const { user, rol, permisos } = await usuarioActual();
  if (!user) return NextResponse.json({ error: "Sin sesión" }, { status: 401 });
  if (!puede(rol, permisos, "ventas")) return NextResponse.json({ error: "Sin permisos" }, { status: 403 });

  const b = (await req.json().catch(() => ({}))) as { pin?: unknown };
  const pin = String(b.pin ?? "").trim();
  if (!PIN_OK.test(pin)) return NextResponse.json({ error: "El PIN tiene entre 4 y 8 dígitos." }, { status: 400 });

  try {
    const r = await verificarPin(pin);
    if (!r.ok) return NextResponse.json({ error: r.error }, { status: 401 });
    const fecha = hoyAR();
    const store = await cookies();
    store.set(COOKIE_CAJA, `${fecha}.${firmar(fecha)}`, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: COOKIE_PATH,
      maxAge: 60 * 60 * 12,
    });
    return NextResponse.json({ ok: true });
  } catch (e) {
    if (e instanceof FaltaMigracion) return NextResponse.json({ error: e.message }, { status: 503 });
    throw e;
  }
}

// PUT /api/caja/pin  { nuevo }  -> cambia el PIN (solo administrador).
export async function PUT(req: NextRequest) {
  const { user, rol } = await usuarioActual();
  if (!user) return NextResponse.json({ error: "Sin sesión" }, { status: 401 });
  if (rol !== "administrador") return NextResponse.json({ error: "Solo el administrador" }, { status: 403 });

  const b = (await req.json().catch(() => ({}))) as { nuevo?: unknown };
  const nuevo = String(b.nuevo ?? "").trim();
  if (!PIN_OK.test(nuevo)) return NextResponse.json({ error: "El PIN tiene entre 4 y 8 dígitos." }, { status: 400 });

  try {
    await cambiarPin(nuevo);
    return NextResponse.json({ ok: true });
  } catch (e) {
    if (e instanceof FaltaMigracion) return NextResponse.json({ error: e.message }, { status: 503 });
    throw e;
  }
}

// DELETE /api/caja/pin -> vuelve a bloquear (borra la cookie).
export async function DELETE() {
  const store = await cookies();
  store.set(COOKIE_CAJA, "", { httpOnly: true, sameSite: "lax", path: COOKIE_PATH, maxAge: 0 });
  // Borra también la cookie vieja que estaba limitada a /tablero/mostrador.
  store.set(COOKIE_CAJA, "", { httpOnly: true, sameSite: "lax", path: "/tablero/mostrador", maxAge: 0 });
  return NextResponse.json({ ok: true });
}
