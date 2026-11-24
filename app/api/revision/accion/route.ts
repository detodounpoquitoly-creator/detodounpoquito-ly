import { createClient } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { usuarioActual } from "@/lib/supabase/server";

const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);

const ACCIONES = ["suma", "resta", "sin_accion"] as const;
type Accion = (typeof ACCIONES)[number];
const esAccion = (v: unknown): v is Accion => ACCIONES.includes(v as Accion);

// POST /api/revision/accion
// body: { id_proveedor, tipo_comprobante, accion_cta_cte, accion_stock }
// Fija la acción de cuenta corriente y de stock para proveedor + tipo (función fijar_accion_proveedor_tipo).
// El nombre del tipo se usa tal cual viene del comprobante: no se normaliza ni se traduce.
export async function POST(req: NextRequest) {
  try {
    const { user, rol } = await usuarioActual();
    if (!user) return NextResponse.json({ error: "Sin sesión" }, { status: 401 });
    if (rol !== "administrador") return NextResponse.json({ error: "Sin permisos" }, { status: 403 });

    const b = (await req.json().catch(() => ({}))) as {
      id_proveedor?: number;
      tipo_comprobante?: string;
      accion_cta_cte?: unknown;
      accion_stock?: unknown;
      accion_costo?: unknown;
      motivo?: unknown;
    };
    const motivo = typeof b.motivo === "string" ? b.motivo.trim() : "";
    if (motivo.length > 200) return NextResponse.json({ error: "El motivo no puede superar 200 caracteres" }, { status: 400 });
    // Validaciones tempranas: mensajes más claros que las excepciones SQL.
    const idProv = Number(b.id_proveedor);
    if (!Number.isInteger(idProv) || idProv <= 0) return NextResponse.json({ error: "Proveedor inválido" }, { status: 400 });
    if (!b.tipo_comprobante) return NextResponse.json({ error: "Falta el tipo de comprobante" }, { status: 400 });
    if (!esAccion(b.accion_cta_cte) || !esAccion(b.accion_stock)) {
      return NextResponse.json({ error: "Acción inválida (suma, resta o sin_accion)" }, { status: 400 });
    }
    // El efecto de costo es binario (Sí = suma, No = sin_accion): "resta" no existe para el costo.
    // Un dato faltante NO activa el costo: queda en sin_accion.
    const accionCosto = b.accion_costo == null || b.accion_costo === "" ? "sin_accion" : b.accion_costo;
    if (accionCosto !== "suma" && accionCosto !== "sin_accion") {
      return NextResponse.json({ error: "El efecto de costo es Sí o No (suma o sin_accion)" }, { status: 400 });
    }
    // Sin esta comprobación, la FK de regla_impacto_proveedor devuelve el texto crudo de Postgres.
    const { data: proveedor, error: errProv } = await supabase.from("proveedores").select("id_proveedor").eq("id_proveedor", idProv).maybeSingle();
    if (errProv) throw errProv;
    if (!proveedor) return NextResponse.json({ error: "Proveedor inexistente" }, { status: 400 });

    const { data, error } = await supabase.rpc("fijar_accion_proveedor_tipo", {
      p_id_proveedor: idProv,
      p_tipo: b.tipo_comprobante,
      p_accion_cta: b.accion_cta_cte,
      p_accion_stock: b.accion_stock,
      p_accion_costo: accionCosto,
      p_usuario: user.email ?? user.id,
      p_motivo: motivo || null,
    });
    if (error) {
      // PGRST202: la función no existe (migración pendiente). Reintentar no ayuda: 503.
      if (error.code === "PGRST202") {
        return NextResponse.json({ error: "La función fijar_accion_proveedor_tipo no existe todavía (migración pendiente)" }, { status: 503 });
      }
      // Errores de negocio de la base (p. ej. 'Tipo inexistente') llegan con su mensaje legible.
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json({ ok: true, ...(typeof data === "object" && data ? data : {}) });
  } catch (error) {
    console.error("Error fijando acción:", error);
    return NextResponse.json({ error: "Error al fijar la acción" }, { status: 500 });
  }
}
