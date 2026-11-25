import { CLASES_ANIMACION_CARGA, IMAGEN_CARGA_DEFECTO, type AnimacionCarga } from "@/lib/apariencia-carga";

// Dibujo de la pantalla de carga, la página 404 y el estado «sin resultados».
// Es un componente presentacional: se usa igual en Server Components y dentro de Tienda (cliente).
export default function CargaTienda({ imagen, animacion, className = "" }: {
  imagen: string;
  animacion: AnimacionCarga;
  className?: string;
}) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={imagen || IMAGEN_CARGA_DEFECTO} alt="De Todo Un Poquito"
      className={`w-auto dark:invert ${CLASES_ANIMACION_CARGA[animacion]} ${className}`} />
  );
}
