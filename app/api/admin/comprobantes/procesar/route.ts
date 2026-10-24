import { NextRequest, NextResponse } from 'next/server';
import { usuarioActual } from '@/lib/supabase/server';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { procesarComprobante, procesarEnSegundoPlano, type ComprobanteLimpio } from '@/lib/scripts/procesar-comprobante';

// POST { comprobante: ComprobanteLimpio, aprobar?: boolean, segundo_plano?: boolean }
// - segundo_plano=false (por defecto): espera y devuelve el resultado paso a paso.
// - segundo_plano=true: responde 202 y procesa después; el resultado queda en auditoria (COMPRAS / PROCESAR_COMPROBANTE).
export async function POST(request: NextRequest) {
  const { sb, user, rol, nombre } = await usuarioActual();
  if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
  if (rol !== 'administrador') return NextResponse.json({ error: 'No autorizado' }, { status: 403 });

  let body: { comprobante?: ComprobanteLimpio; aprobar?: unknown; segundo_plano?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 });
  }
  const c = body.comprobante;
  if (!c || typeof c !== 'object' || !Array.isArray(c.items)) {
    return NextResponse.json({ error: 'Falta comprobante con items' }, { status: 400 });
  }

  const datos: ComprobanteLimpio = { ...c, usuario_responsable: c.usuario_responsable?.trim() || nombre || user.email || 'admin' };
  // lectorIngresos: ver OpcionesProceso (solo lectura de ingresos_sin_confirmar, ya verificado el rol administrador).
  const opciones = { aprobar: body.aprobar === true, lectorIngresos: supabaseAdmin() };

  if (body.segundo_plano === true) {
    procesarEnSegundoPlano(sb, datos, opciones);
    return NextResponse.json({ estado: 'en_cola' }, { status: 202 });
  }

  const res = await procesarComprobante(sb, datos, opciones);
  const status = { invalido: 400, sin_permiso: 403, duplicado: 409, error: 500 }[res.estado as string] ?? 200;
  return NextResponse.json(res, { status });
}
