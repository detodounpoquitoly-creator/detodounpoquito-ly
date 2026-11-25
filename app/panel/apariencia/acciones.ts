"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { usuarioActual } from "@/lib/supabase/server";
import { ANIMACIONES_CARGA, IMAGEN_CARGA_DEFECTO, TEXTO_CARGA_DEFECTO, urlImagenCarga } from "@/lib/apariencia-carga";

const volver = (msg: string, ok: boolean) =>
  redirect(`/panel/apariencia?${ok ? "ok" : "error"}=${encodeURIComponent(msg)}`);

export async function guardarApariencia(form: FormData) {
  const { sb, rol } = await usuarioActual();
  if (rol !== "administrador") volver("Solo el administrador puede cambiar la apariencia.", false);

  const instagram = String(form.get("instagram") ?? "").trim();
  const facebook = String(form.get("facebook") ?? "").trim();
  const esLinkValido = (v: string) => v === "" || /^https:\/\//.test(v);
  if (!esLinkValido(instagram) || !esLinkValido(facebook)) volver("Los links tienen que empezar con https://", false);

  // Imagen/texto/animación de la pantalla de carga de la tienda.
  const cargandoUrl = String(form.get("cargando_url") ?? "").trim();
  const cargandoTexto = String(form.get("cargando_texto") ?? TEXTO_CARGA_DEFECTO).trim().slice(0, 80);
  const cargandoAnim = String(form.get("cargando_animacion") ?? "latido");
  if (!urlImagenCarga(cargandoUrl)) volver("La imagen de carga tiene que ser una URL https:// o una ruta que empiece con /.", false);
  if (!(ANIMACIONES_CARGA as readonly string[]).includes(cargandoAnim)) volver("Elegí una animación válida.", false);

  let imagenCarga = cargandoUrl || IMAGEN_CARGA_DEFECTO;
  const archivoCarga = form.get("cargando_archivo");
  if (archivoCarga instanceof File && archivoCarga.size > 0) {
    if (!["image/jpeg", "image/png", "image/webp"].includes(archivoCarga.type)) volver("La imagen de carga tiene que ser JPG, PNG o WebP.", false);
    if (archivoCarga.size > 500 * 1024) volver("La imagen de carga pesa más de 500 KB.", false);
    const ruta = `cargando-${Date.now()}.${archivoCarga.type.split("/")[1]}`;
    const { error: errCarga } = await sb.storage.from("portada").upload(ruta, archivoCarga, { contentType: archivoCarga.type, cacheControl: "3600" });
    if (errCarga) volver("No se pudo subir la imagen de carga: " + errCarga.message, false);
    const { data } = sb.storage.from("portada").getPublicUrl(ruta);
    imagenCarga = data.publicUrl;
  }

  const modo = form.get("modo") === "fondo" ? "fondo" : "banner";
  await sb.from("configuracion").upsert({ clave: "imagen_portada_modo", valor: modo, actualizado_en: new Date().toISOString() });

  const archivo = form.get("imagen");
  if (archivo instanceof File && archivo.size > 0) {
    if (!["image/jpeg", "image/png", "image/webp"].includes(archivo.type)) volver("La imagen tiene que ser JPG, PNG o WebP.", false);
    if (archivo.size > 500 * 1024) volver("La imagen pesa más de 500 KB.", false);
    const ruta = `portada-${Date.now()}.${archivo.type.split("/")[1]}`;
    const { error: errSubida } = await sb.storage.from("portada").upload(ruta, archivo, { contentType: archivo.type, cacheControl: "3600" });
    if (errSubida) volver("No se pudo subir la imagen: " + errSubida.message, false);
    const { data } = sb.storage.from("portada").getPublicUrl(ruta);
    const { error: errImg } = await sb.from("configuracion").upsert({ clave: "imagen_portada", valor: data.publicUrl, actualizado_en: new Date().toISOString() });
    if (errImg) volver("No se pudo guardar la imagen: " + errImg.message, false);
  }

  const ahora = new Date().toISOString();
  const { error: errRedes } = await sb.from("configuracion").upsert([
    { clave: "instagram", valor: instagram, actualizado_en: ahora },
    { clave: "facebook", valor: facebook, actualizado_en: ahora },
  ]);
  if (errRedes) volver("No se pudieron guardar las redes: " + errRedes.message, false);

  const { error: errCarga } = await sb.from("configuracion").upsert([
    { clave: "cargando_imagen", valor: imagenCarga, actualizado_en: ahora },
    { clave: "cargando_texto", valor: cargandoTexto, actualizado_en: ahora },
    { clave: "cargando_animacion", valor: cargandoAnim, actualizado_en: ahora },
  ]);
  if (errCarga) volver("No se pudo guardar la imagen de carga: " + errCarga.message, false);

  revalidatePath("/");
  volver("Cambios guardados.", true);
}
