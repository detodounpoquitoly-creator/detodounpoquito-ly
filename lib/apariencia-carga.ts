// Configuración compartida de la pantalla de carga de la tienda.
// El administrador la edita en /panel/apariencia; el cargador la lee en el servidor.

export const IMAGEN_CARGA_DEFECTO = "/logo-sin-fondo.png";
export const TEXTO_CARGA_DEFECTO = "Cargando la tienda…";

export const ANIMACIONES_CARGA = ["latido", "rebote", "giro", "aparecer", "ninguna"] as const;
export type AnimacionCarga = (typeof ANIMACIONES_CARGA)[number];

export const CLASES_ANIMACION_CARGA: Record<AnimacionCarga, string> = {
  latido: "dtup-carga-latido",
  rebote: "dtup-carga-rebote",
  giro: "dtup-carga-giro",
  aparecer: "dtup-carga-aparecer",
  ninguna: "",
};

export function animacionCarga(valor: string | undefined): AnimacionCarga {
  return ANIMACIONES_CARGA.includes(valor as AnimacionCarga) ? (valor as AnimacionCarga) : "latido";
}

// Solo rutas internas o URLs https; evita javascript:, data: y otros esquemas raros en el <img>.
export function urlImagenCarga(valor: string): boolean {
  if (valor === "") return true;
  if (valor.startsWith("//")) return false; // URL relativa al protocolo: mejor no permitirla.
  return /^(https:\/\/|\/)/.test(valor);
}

export type ConfigCarga = { imagen: string; texto: string; animacion: AnimacionCarga };

// Normaliza la configuración guardada. Si falta la clave de texto, usa el default;
// si existe vacía, el administrador quiso ocultarlo.
export function configCarga(v: Record<string, string | undefined>): ConfigCarga {
  return {
    imagen: v.cargando_imagen && urlImagenCarga(v.cargando_imagen) ? v.cargando_imagen : IMAGEN_CARGA_DEFECTO,
    texto: v.cargando_texto === undefined ? TEXTO_CARGA_DEFECTO : v.cargando_texto,
    animacion: animacionCarga(v.cargando_animacion),
  };
}
