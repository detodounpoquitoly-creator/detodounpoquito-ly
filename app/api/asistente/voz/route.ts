import { NextResponse, type NextRequest } from "next/server";
import { usuarioActual } from "@/lib/supabase/server";
import { ErrorTranscripcion, transcribir } from "@/lib/transcribir";
import { normalizarFrase, tablaAsistente, type ComandoAsistente } from "@/lib/asistente";

// Voz del asistente (fase 1): transcribe con Groq Whisper, compara 100% contra comandos aprobados
// y registra el uso. No ejecuta acciones: eso queda para una fase posterior con confirmación.

export async function POST(req: NextRequest) {
  const { sb, user, rol } = await usuarioActual();
  if (!user) return NextResponse.json({ error: "Tenés que iniciar sesión." }, { status: 401 });
  if (rol !== "administrador" && rol !== "vendedor") {
    return NextResponse.json({ error: "No tenés permiso para usar el asistente." }, { status: 403 });
  }

  const form = await req.formData().catch(() => null);
  const audio = form?.get("audio");
  if (!(audio instanceof Blob)) return NextResponse.json({ error: "No se recibió audio." }, { status: 400 });

  // 1. Transcripción
  let texto: string;
  try {
    texto = await transcribir(audio);
  } catch (e) {
    if (e instanceof ErrorTranscripcion) return NextResponse.json({ error: e.message }, { status: e.status });
    throw e;
  }
  if (!texto) {
    return NextResponse.json({ texto: "", estado: "vacio", mensaje: "No se escuchó nada. Mantené el micrófono apretado mientras hablás." });
  }

  // 2. Comparación 100% contra la memoria
  const norm = normalizarFrase(texto);
  const comandos = tablaAsistente(sb, "asistente_comandos");
  const { data, error } = await comandos.select("id,frase,frase_norm,accion,estado,created_at").eq("frase_norm", norm).maybeSingle();

  let estado: "aprobado" | "pendiente" | "rechazado" | "nuevo" | "sin_memoria";
  let mensaje: string;
  let accion: string | null = null;

  if (error) {
    estado = "sin_memoria";
    mensaje = "La memoria del asistente todavía no está creada en la base.";
  } else if (data) {
    const c = data as ComandoAsistente;
    if (c.estado === "aprobado") {
      estado = "aprobado";
      accion = c.accion;
      mensaje = `Comando reconocido: ${c.accion ?? c.frase}. Todavía no ejecuta acciones desde la voz.`;
    } else if (c.estado === "rechazado") {
      estado = "rechazado";
      mensaje = "Ese comando fue rechazado por el administrador.";
    } else {
      estado = "pendiente";
      mensaje = "Ese comando ya está pendiente de aprobación.";
    }
  } else {
    // Frase nueva: queda pendiente para que el administrador la apruebe
    const { error: errIns } = await comandos.insert({ frase: texto, frase_norm: norm, estado: "pendiente" });
    if (errIns) {
      estado = "sin_memoria";
      mensaje = "No se pudo guardar el comando nuevo.";
    } else {
      estado = "nuevo";
      mensaje = "No lo reconozco. Quedó pendiente para entrenar al asistente.";
    }
  }

  // 3. Registro (no bloquea la respuesta si falla)
  const { error: errReg } = await tablaAsistente(sb, "asistente_registro").insert({
    tipo: "voz",
    entrada: texto.slice(0, 500),
    resultado: estado,
  });
  if (errReg) console.error("Registro de voz no guardado:", errReg.message);

  return NextResponse.json({ texto, estado, accion, mensaje });
}
