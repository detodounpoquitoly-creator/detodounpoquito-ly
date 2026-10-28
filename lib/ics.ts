// Evento de calendario (.ics) para que el cliente lo guarde en el calendario del celular, con alarma propia:
// sirve aunque no tenga activados los avisos de la tienda. Repetición cada `cadaDias` días si corresponde.
const dosDig = (n: number) => String(n).padStart(2, "0");
const fechaIcs = (d: Date) => `${d.getFullYear()}${dosDig(d.getMonth() + 1)}${dosDig(d.getDate())}`;
const texto = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");

export function descargarIcs({ titulo, descripcion, fecha, cadaDias, url }: {
  titulo: string; descripcion: string; fecha: Date; cadaDias: number | null; url: string;
}) {
  const dia = fechaIcs(fecha);
  const ahora = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
  const lineas = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//De Todo Un Poquito//Mascotas//ES", "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT",
    `UID:${dia}-${Math.random().toString(36).slice(2)}@dtup`,
    `DTSTAMP:${ahora}`,
    // Hora local de quien lo guarda (sin zona): 10 a 10:30.
    `DTSTART:${dia}T100000`, `DTEND:${dia}T103000`,
    ...(cadaDias ? [`RRULE:FREQ=DAILY;INTERVAL=${cadaDias}`] : []),
    `SUMMARY:${texto(titulo)}`, `DESCRIPTION:${texto(descripcion)}`, `URL:${url}`,
    "BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${texto(titulo)}`, "TRIGGER:-P1D", "END:VALARM",
    "BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${texto(titulo)}`, "TRIGGER:PT0M", "END:VALARM",
    "END:VEVENT", "END:VCALENDAR",
  ];
  const blob = new Blob([lineas.join("\r\n")], { type: "text/calendar;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${titulo.replace(/[^\w áéíóúñÁÉÍÓÚÑ-]/g, "").trim() || "recordatorio"}.ics`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
