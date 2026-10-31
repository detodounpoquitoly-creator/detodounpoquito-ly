import { NextResponse } from 'next/server';
import { usuarioActual } from '@/lib/supabase/server';

// ID de la tarea programada "Ciclo diario comprobantes DTup"
const TRIGGER_ID = 'trig_01GKaSzspCY1924iQ9ZSx5RR';

// Dispara el ciclo de comprobantes bajo demanda.
// Requiere la variable de entorno ANTHROPIC_API_KEY en Vercel.
export async function POST() {
  const { user, rol } = await usuarioActual();
  if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
  if (rol !== 'administrador') return NextResponse.json({ error: 'No autorizado' }, { status: 403 });

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { error: 'Variable ANTHROPIC_API_KEY no configurada en Vercel. Agregala en Settings → Environment Variables.' },
      { status: 500 }
    );
  }

  try {
    const res = await fetch(
      `https://api.anthropic.com/v1/triggers/${TRIGGER_ID}/fire`,
      {
        method: 'POST',
        headers: {
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
          'content-type': 'application/json',
        },
        body: JSON.stringify({}),
      }
    );

    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      console.error('[ciclo/fire] status:', res.status, txt);
      return NextResponse.json(
        { error: `No se pudo iniciar el ciclo (${res.status}). Revisá los logs de Vercel.` },
        { status: 502 }
      );
    }

    return NextResponse.json({
      ok: true,
      mensaje: 'Ciclo iniciado — los resultados aparecerán en 2–3 minutos.',
    });
  } catch (err) {
    console.error('[ciclo/fire]', err);
    return NextResponse.json(
      { error: 'Error de red al intentar iniciar el ciclo.' },
      { status: 500 }
    );
  }
}
