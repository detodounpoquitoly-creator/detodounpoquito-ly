import { NextResponse, type NextRequest } from "next/server";
import { usuarioActual } from "@/lib/supabase/server";
import { ErrorTranscripcion, transcribir } from "@/lib/transcribir";

// Solo transcribe (dictado del asistente y del entrenamiento). No compara ni guarda nada.
export async function POST(req: NextRequest) {
  const { user, rol } = await usuarioActual();
  if (!user) return NextResponse.json({ error: "Tenés que iniciar sesión." }, { status: 401 });
  if (rol !== "administrador" && rol !== "vendedor") return NextResponse.json({ error: "No tenés permiso para usar el asistente." }, { status: 403 });

  const form = await req.formData().catch(() => null);
  const audio = form?.get("audio");
  if (!(audio instanceof Blob)) return NextResponse.json({ error: "No se recibió audio." }, { status: 400 });
  try {
    return NextResponse.json({ texto: await transcribir(audio) });
  } catch (e) {
    if (e instanceof ErrorTranscripcion) return NextResponse.json({ error: e.message }, { status: e.status });
    throw e;
  }
}
