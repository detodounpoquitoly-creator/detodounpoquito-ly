// Transcripción de audio con Groq Whisper (compartida por la voz del asistente y el dictado del entrenamiento).
export const MAX_BYTES_AUDIO = 4 * 1024 * 1024;
const MODELO_VOZ = "whisper-large-v3-turbo";

export class ErrorTranscripcion extends Error {
  constructor(mensaje: string, public status: number) {
    super(mensaje);
  }
}

export async function transcribir(audio: Blob): Promise<string> {
  const key = process.env.GROQ_API_KEY || process.env.Grock_API_Key;
  if (!key) throw new ErrorTranscripcion("Falta la clave de Groq en el servidor.", 500);
  if (audio.size === 0) throw new ErrorTranscripcion("No se recibió audio.", 400);
  if (audio.size > MAX_BYTES_AUDIO) throw new ErrorTranscripcion("La grabación es demasiado larga. Probá con una más corta.", 413);

  const fd = new FormData();
  fd.append("file", audio, "audio.webm");
  fd.append("model", MODELO_VOZ);
  fd.append("language", "es");
  fd.append("response_format", "json");
  const tr = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}` },
    body: fd,
  });
  if (!tr.ok) {
    const detalle = await tr.text().catch(() => "");
    console.error("Groq transcripción respondió con error:", tr.status, detalle.slice(0, 300));
    throw new ErrorTranscripcion(`No se pudo transcribir el audio (Groq ${tr.status}).`, 502);
  }
  const { text } = (await tr.json()) as { text?: string };
  return (text ?? "").trim();
}
